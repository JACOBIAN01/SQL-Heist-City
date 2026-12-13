import {
  type HeistSettings,
  type PoliceMessage,
  type RoadblocksMessage,
  type Rng,
} from '@heist/shared';
import type { Player } from '../game/Player';
import type { HeistEvents } from './HeistEvents';
import type { MatchApi } from './MatchApi';
import { nearestVisible } from './NpcDriver';
import { Arrest } from './police/Arrest';
import { Helicopter } from './police/Helicopter';
import { Dispatch } from './police/Dispatch';
import {
  distance,
  OfficerOrders,
  type Officer,
  type Patrol,
  type Point,
} from './police/OfficerOrders';
import { SearchArea } from './police/SearchArea';
import { SpikeStrips } from './police/SpikeStrips';
import { Witnesses } from './police/Witnesses';

type Crime = keyof Settings['crimeStars'];
type Settings = HeistSettings['police'];

/** How far ahead of a moving target a roadblock is set (m). */
const BLOCK_AHEAD = 70;
/** Officers on foot this far (m) from a target who drives off are no use; a car comes instead. */
const LEFT_BEHIND = 90;
/** The strip of spikes lies this far (m) before the roadblock and leaves room at the kerbs. */
const SPIKES_BEFORE = 14;
const SPIKES_LENGTH = 8;
/** The most helicopters over the city at once, and how often (ticks) their place is told. */
const MAX_HELICOPTERS = 2;
const HELICOPTER_TICKS = 4;

interface Heat {
  stars: number;
  /** What the police know of where they are. */
  readonly search: SearchArea;
  readonly arrest: Arrest;
  readonly officers: Officer[];
  readonly patrols: Patrol[];
  helicopter: Helicopter | undefined;
  /** The roadblock has been set for this many stars (0 none). */
  blockFor: number;
  /** Where the roadblock stands (its middle), if set. */
  blockAt?: Point;
  /** What the player was last told, so they are only told of changes. */
  told: string;
}

/** What the getaway tells the police (Phase 31.3). */
export interface PoliceIntel {
  /** Intel the player holds on the bank they are robbing (0 when not on a heist). */
  levelOf(player: Player): number;
  /** Where a player on the getaway is making for, if they are. */
  destination(player: Player): { x: number; z: number } | undefined;
}

/**
 * The police (Phases 29.4 and 44). Crimes that somebody saw — cracking a vault lock, bringing down
 * a guard, killing a player or an officer — earn stars. For each star officers are sent, in patrol
 * cars that appear out of sight; from the higher levels a roadblock, then spikes and a helicopter.
 * They go by what they have seen: lose them, stay out of the area they search, and the stars go one
 * by one. With one star they come to arrest; with more they shoot, though giving up still works.
 *
 * Pattern: Observer (of the heist events) — Why: the vault and combat rules know nothing of the
 * police; each crime is an event they already publish.
 */
export class PoliceSystem {
  private readonly heat = new Map<Player, Heat>();
  private readonly witnesses: Witnesses;
  private readonly spikes: SpikeStrips;
  private readonly dispatch: Dispatch;
  private readonly orders: OfficerOrders;
  private helicoptersTold = false;
  /** An officer arrested this player: what that costs them is the heist's business. */
  onArrest: ((player: Player) => void) | undefined;

  constructor(
    private readonly match: MatchApi,
    private readonly settings: () => Settings,
    private readonly events: HeistEvents,
    private readonly rng: Rng,
    /** Whether police are wanted in this room at all (not in the tutorial or a duel room). */
    private readonly active: () => boolean,
    private readonly intel: PoliceIntel = { levelOf: () => 0, destination: () => undefined },
  ) {
    this.witnesses = new Witnesses(match);
    this.spikes = new SpikeStrips(match);
    this.dispatch = new Dispatch(match, rng);
    this.orders = new OfficerOrders(match, rng);
    events.subscribe((event) => {
      // The bank's own alarm makes that call.
      if (event.type === 'lock_opened' && event.player && !event.quiet)
        this.crime(event.player, 'lock');
      if (event.type === 'kill' && !event.victim.isDummy && event.killer !== event.victim)
        this.report(event.killer, 'kill');
    });
  }

  /** Stars a player has now. */
  starsOf(player: Player): number {
    return this.heat.get(player)?.stars ?? 0;
  }

  /** The officers as the city database lists them (Phase 33.1). */
  snapshot(): { id: number; target: number; x: number; z: number; role: string }[] {
    return [...this.heat].flatMap(([target, heat]) =>
      heat.officers
        .filter((o) => o.player.alive)
        .map((o) => ({
          id: o.player.id,
          target: target.id,
          x: o.player.body.x,
          z: o.player.body.z,
          role: o.post ? 'roadblock' : 'chase',
        })),
    );
  }

  /** A car left to the dispatcher to clear away once nobody needs it. */
  adopt(carId: number): void {
    this.dispatch.adopt(carId);
  }

  /** Whether any officer chasing this player can see them (for stealth). */
  canSee(player: Player): boolean {
    const range = this.settings().sightRange;
    return this.officers().some(
      (o) => o.alive && nearestVisible(this.match, o, [player], range) !== undefined,
    );
  }

  /** Officers on the street right now (for tests and the debug overlay). */
  officers(): Player[] {
    return [...this.heat.values()].flatMap((h) => h.officers.map((o) => o.player));
  }

  /** Something that is a crime if anybody saw it: the stars come when it is reported (44.3). */
  report(player: Player, kind: Crime): void {
    const s = this.settings();
    if (!this.canBeWanted(player)) return;
    const seen = this.witnesses.see(player, s, () => this.crime(player, kind));
    if (seen === 'calling') this.match.sendJson(player, { t: 'witness', seconds: s.callSeconds });
  }

  /** Took somebody's car: only a crime with the law looking on. */
  carStolen(player: Player): void {
    if (this.canBeWanted(player) && this.witnesses.officerSees(player, this.settings()))
      this.crime(player, 'theft');
  }

  private canBeWanted(player: Player): boolean {
    return this.settings().enabled && this.active() && !player.isDummy && player.alive;
  }

  /** A crime the police know of: the player earns stars. */
  crime(player: Player, kind: Crime): void {
    const s = this.settings();
    if (!this.canBeWanted(player)) return;
    const heat = this.heat.get(player) ?? {
      stars: 0,
      search: new SearchArea(player.body),
      arrest: new Arrest(),
      officers: [],
      patrols: [],
      helicopter: undefined,
      blockFor: 0,
      told: '',
    };
    this.heat.set(player, heat);
    heat.search.spot(player.body);
    this.setStars(player, heat, Math.min(s.maxStars, heat.stars + s.crimeStars[kind]));
    if (heat.stars === 0) this.clear(player);
  }

  private setStars(player: Player, heat: Heat, stars: number): void {
    if (heat.stars === stars) return;
    heat.stars = stars;
    this.tell(player, heat);
    this.events.publish({ type: 'stars', player, stars });
  }

  /** An officer was brought down: a crime by whoever did it, and the officer is gone. */
  officerDown(officer: Player, killer: Player | undefined): void {
    if (killer && !killer.isDummy) this.crime(killer, 'officer');
    for (const h of this.heat.values()) {
      const i = h.officers.findIndex((o) => o.player === officer);
      if (i >= 0) h.officers.splice(i, 1);
    }
    this.match.removeNpc(officer);
  }

  /** Somebody joined: the spikes that lie there already. */
  onJoin(player: Player): void {
    const spikes = this.spikes.message();
    if (spikes.strips.length > 0) this.match.sendJson(player, spikes);
  }

  /** A person left, died or was arrested: their record and their officers go. */
  clear(player: Player): void {
    this.witnesses.forget(player);
    const heat = this.heat.get(player);
    if (!heat) return;
    const here = this.match.getPlayer(player.id) === player;
    const hadBlock = heat.blockAt !== undefined;
    this.dismiss(player, heat);
    this.heat.delete(player);
    if (hadBlock && here)
      this.match.sendJson(player, { t: 'roadblocks', posts: [] } satisfies RoadblocksMessage);
    if (heat.told !== '' && here) {
      this.match.sendJson(player, { t: 'police', stars: 0, max: this.settings().maxStars });
      if (heat.stars > 0) this.events.publish({ type: 'stars', player, stars: 0 });
    }
  }

  /** A new round: nobody is wanted. */
  reset(): void {
    for (const p of [...this.heat.keys()]) this.clear(p);
    this.dispatch.reset();
  }

  onTick(): void {
    const s = this.settings();
    if (!s.enabled || !this.active()) return;
    const dt = 1 / this.match.tickRate;
    this.witnesses.onTick();
    this.spikes.onTick();
    for (const [player, heat] of [...this.heat]) {
      if (!player.alive || this.match.getPlayer(player.id) !== player) {
        this.clear(player);
        continue;
      }
      this.staff(player, heat, s);
      if (this.officersAct(player, heat, s, dt)) heat.search.spot(player.body);
      else if (heat.search.unseen(player.body, heat.stars, dt, s)) {
        this.setStars(player, heat, heat.stars - 1);
        if (heat.stars <= 0) {
          this.clear(player);
          continue;
        }
      }
      this.tell(player, heat);
    }
    this.tellHelicopters();
    this.dispatch.clearCars(this.heat.values());
  }

  /** Makes the police on the street match the stars: one new patrol a tick, the roadblock, the helicopter. */
  private staff(player: Player, heat: Heat, s: Settings): void {
    const chasers = heat.officers.filter((o) => !o.post);
    const missing = heat.stars * s.perStar - chasers.length;
    if (missing > 0)
      this.dispatch.sendPatrol(heat, heat.search, s, Math.min(missing, s.officersPerCar));
    else if (missing < 0) this.dispatch.drop(heat, chasers.at(-1) as Officer);
    const blockWanted = heat.stars >= s.roadblockFromStars;
    if (!blockWanted && heat.blockFor !== 0) {
      for (const o of heat.officers.filter((x) => x.post)) this.dispatch.drop(heat, o);
      heat.blockFor = 0;
      this.spikes.lift(player.id);
      this.tellBlocks(player, heat, undefined);
    } else if (blockWanted && heat.blockFor === 0) this.setBlock(player, heat, s);
    this.staffHelicopter(player, heat, s);
  }

  private setBlock(player: Player, heat: Heat, s: Settings): void {
    const { at, dir } = this.roadblock(player);
    heat.blockFor = heat.stars;
    // Across the way the target is heading: sideways to it. Good intel thins it to one officer.
    const posts = [-2.5, 2.5].map((k) => ({ x: at.x - dir.z * k, z: at.z + dir.x * k }));
    const held = this.intel.levelOf(player) >= s.intelThinLevel ? posts.slice(0, 1) : posts;
    for (const post of held) this.dispatch.spawn(heat, s, { ...post, yaw: 0 }, post);
    if (heat.stars >= s.spikesFromStars)
      this.spikes.lay(player.id, {
        x: at.x - dir.x * SPIKES_BEFORE,
        z: at.z - dir.z * SPIKES_BEFORE,
        yaw: Math.atan2(dir.x, dir.z),
        length: SPIKES_LENGTH,
      });
    this.tellBlocks(player, heat, at);
  }

  private staffHelicopter(player: Player, heat: Heat, s: Settings): void {
    if (heat.stars < s.helicopterFromStars) {
      heat.helicopter = undefined;
      return;
    }
    if (heat.helicopter) return;
    const flying = [...this.heat.values()].filter((h) => h.helicopter).length;
    if (flying >= MAX_HELICOPTERS) return;
    const angle = this.rng.next() * Math.PI * 2;
    heat.helicopter = new Helicopter(player.id, heat.search, angle, s.helicopterHeight);
  }

  /** Everybody does their job for a tick; true when one of them has the player in sight. */
  private officersAct(player: Player, heat: Heat, s: Settings, dt: number): boolean {
    let spotted = false;
    let nearOfficer = false;
    const helicopter = heat.helicopter;
    if (helicopter) {
      helicopter.fly(heat.search, SearchArea.radius(heat.stars, s), dt, s);
      spotted = helicopter.sees(this.match, player, s);
    }
    for (const o of [...heat.officers]) {
      if (!o.player.alive) continue;
      const d = distance(o.player.body, player.body);
      if (d > s.activeRange) continue;
      const sees = nearestVisible(this.match, o.player, [player], s.sightRange) !== undefined;
      spotted ||= sees;
      const patrol = heat.patrols.find((p) => p.car.id === o.player.vehicleId);
      if (patrol) this.orders.ride(o, patrol, player, heat, sees, s);
      else {
        nearOfficer ||= sees && d <= s.arrestRange;
        if (!o.post && !sees && player.vehicleId !== 0 && d > LEFT_BEHIND)
          this.dispatch.drop(heat, o);
        else this.orders.walk(o, player, heat, sees, s);
      }
    }
    const arrest = heat.arrest.step(player, nearOfficer, dt, s);
    if (arrest === 'arrested') this.onArrest?.(player);
    else if (arrest)
      this.match.sendJson(player, {
        t: 'arrest',
        state: arrest,
        ...(arrest === 'holding' ? { seconds: s.arrestSeconds } : {}),
      });
    return spotted;
  }

  private dismiss(player: Player, heat: Heat): void {
    this.dispatch.dismiss(heat);
    heat.blockFor = 0;
    heat.helicopter = undefined;
    this.spikes.lift(player.id);
  }

  /** Tells a player with enough intel where the roadblock is (or that it is gone). */
  private tellBlocks(player: Player, heat: Heat, at: { x: number; z: number } | undefined): void {
    if (at) heat.blockAt = at;
    else delete heat.blockAt;
    if (this.intel.levelOf(player) < this.settings().intelRevealLevel && at) return;
    const message: RoadblocksMessage = { t: 'roadblocks', posts: at ? [at] : [] };
    this.match.sendJson(player, message);
  }

  /** The roadblock's middle for a player (for tests). */
  roadblockOf(player: Player): { x: number; z: number } | undefined {
    return this.heat.get(player)?.blockAt;
  }

  /**
   * Where a roadblock goes: the street ahead of where the target is heading, at the nearest
   * junction. On the getaway the police have guessed where the loot is going: ahead is the way to
   * the nearest safehouse.
   */
  private roadblock(target: Player): { at: Point; dir: Point } {
    const b = target.body;
    const speed = Math.hypot(b.vx, b.vz);
    const goal = this.intel.destination(target);
    const toGoal = goal ? Math.hypot(goal.x - b.x, goal.z - b.z) : 0;
    const dir =
      goal && toGoal > 1
        ? { x: (goal.x - b.x) / toGoal, z: (goal.z - b.z) / toGoal }
        : speed > 0.5
          ? { x: b.vx / speed, z: b.vz / speed }
          : { x: -Math.sin(target.yaw), z: -Math.cos(target.yaw) };
    const ahead = { x: b.x + dir.x * BLOCK_AHEAD, z: b.z + dir.z * BLOCK_AHEAD };
    const city = this.match.map.city;
    const near = (lines: readonly number[], v: number) =>
      lines.reduce((best, l) => (Math.abs(l - v) < Math.abs(best - v) ? l : best), lines[0] ?? v);
    const at = city
      ? { x: near(city.streetLinesX, ahead.x), z: near(city.streetLinesZ, ahead.z) }
      : ahead;
    // Square to the street: along whichever axis the target mostly goes.
    const square =
      Math.abs(dir.x) > Math.abs(dir.z)
        ? { x: Math.sign(dir.x), z: 0 }
        : { x: 0, z: Math.sign(dir.z) || 1 };
    return { at, dir: city ? square : dir };
  }

  /** The wanted level and what the police know, when any of it changed. */
  private tell(player: Player, heat: Heat): void {
    const s = this.settings();
    const { seen, x, z } = heat.search;
    const radius = SearchArea.radius(heat.stars, s);
    const area = seen ? undefined : { x: Math.round(x), z: Math.round(z), radius };
    const key = `${heat.stars}:${area ? `${area.x},${area.z}` : 'seen'}`;
    if (key === heat.told) return;
    heat.told = key;
    this.match.sendJson(player, {
      t: 'police',
      stars: heat.stars,
      max: s.maxStars,
      seen,
      ...(area ? { area } : {}),
    } satisfies PoliceMessage);
  }

  private tellHelicopters(): void {
    if (this.match.tick % HELICOPTER_TICKS !== 0) return;
    const list = [...this.heat.values()].flatMap(({ helicopter: h }) =>
      h
        ? [{ id: h.id, x: cm(h.x), y: h.y, z: cm(h.z), lookX: cm(h.lookX), lookZ: cm(h.lookZ) }]
        : [],
    );
    // And once with nobody in the air when the last one goes.
    if (list.length === 0 && !this.helicoptersTold) return;
    this.helicoptersTold = list.length > 0;
    this.match.broadcastJson({ t: 'helicopters', list });
  }
}

/** To the centimetre: shorter on the wire. */
const cm = (v: number): number => Math.round(v * 100) / 100;
