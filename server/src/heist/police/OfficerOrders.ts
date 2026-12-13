import type { HeistSettings, Rng } from '@heist/shared';
import type { Player } from '../../game/Player';
import type { Vehicle } from '../../game/VehicleFleet';
import type { MatchApi } from '../MatchApi';
import { CHEST, driveNpc, type NpcState } from '../NpcDriver';
import { Arrest } from './Arrest';
import type { PatrolDriver } from './PatrolDriver';
import { SearchArea } from './SearchArea';

type Settings = HeistSettings['police'];
export type Point = { readonly x: number; readonly z: number };

export interface Officer {
  readonly player: Player;
  /** A roadblock officer stays at its post instead of chasing. */
  readonly post: Point | undefined;
  readonly npc: NpcState;
  /** Which way it is sidestepping to get round an obstacle, until the tick. */
  detour: { dir: 1 | -1; until: number } | undefined;
}

/** A car that brought officers, and how it is driven. */
export interface Patrol {
  readonly car: Vehicle;
  readonly driver: PatrolDriver;
}

/** The police after one player, as far as a single officer needs to know. */
export interface Hunt {
  readonly stars: number;
  readonly search: SearchArea;
  readonly officers: readonly Officer[];
}

export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** How far from a street's centre line still counts as being on it (street plus pavement, m). */
const ON_STREET = 8;
/** Close enough to shoot: officers stop and fire instead of walking into the target. */
const STAND_OFF = 9;
/** Coming to arrest somebody they walk right up (m). */
const HANDS_ON = 1.4;
/** Arrived at a post (m). */
const ARRIVED = 1.2;
/** Ticks an officer may be stuck before it tries going round (sidestepping). */
const DETOUR_TICKS = 30;
/** A patrol car stops this far (m) from somebody on foot, and its officers get out. */
const PULL_UP = 15;
/** Below this speed (m/s) they open the doors. */
const DOORS_OPEN = 2.5;
/** Chasing a car, this close (m) and in sight, they drive straight at it. */
const RAM_RANGE = 26;

/**
 * What one officer does this tick, in the patrol car or on foot. It only decides; moving, aiming
 * and shooting go through the same commands a player's client sends.
 */
export class OfficerOrders {
  constructor(
    private readonly match: MatchApi,
    private readonly rng: Rng,
  ) {}

  /** In the patrol car: the driver drives, whoever sits beside shoots, and near somebody on foot both get out. */
  ride(
    o: Officer,
    { car, driver }: Patrol,
    player: Player,
    hunt: Hunt,
    sees: boolean,
    s: Settings,
  ): void {
    const { garage } = this.match;
    const goal = this.whereTo(o, hunt, player, s);
    const d = distance(car.state, goal);
    const onFoot = player.vehicleId === 0 || !hunt.search.seen;
    const speed = Math.hypot(car.state.speed, car.state.slide);
    const broken = car.burnsUntil !== 0 || car.flat;
    if (broken || (onFoot && d < PULL_UP)) {
      if (speed < DOORS_OPEN) garage.stepOut(o.player);
      else if (car.driver === o.player.id) driver.brake(o.player, o.npc, car);
      return;
    }
    if (car.driver === 0) garage.stepOut(o.player); // the one at the wheel is gone
    if (car.driver !== o.player.id) {
      this.shootFrom(o, player, sees && hunt.stars >= s.shootFromStars, s);
      return;
    }
    driver.drive(o.player, o.npc, car, goal, sees && !onFoot && d < RAM_RANGE, s.patrolSpeed);
  }

  /** On foot: to where the player is, or was; close enough they shoot, or walk up and arrest. */
  walk(o: Officer, player: Player, hunt: Hunt, sees: boolean, s: Settings): void {
    const { tick } = this.match;
    const body = o.player.body;
    const d = distance(body, player.body);
    const shoots = hunt.stars >= s.shootFromStars;
    // Guns stay down for somebody who gives up right there.
    const givesUp = Arrest.givesUp(player) && d < s.arrestRange * 2;
    const standOff = shoots && !Arrest.givesUp(player) ? STAND_OFF : HANDS_ON;
    let goal: Point | undefined;
    if (o.post) goal = distance(o.post, body) > ARRIVED ? o.post : undefined;
    else if (!sees || d > standOff) goal = this.route(body, this.whereTo(o, hunt, player, s), sees);
    const aim = sees ? { x: player.body.x, y: player.body.y + CHEST, z: player.body.z } : undefined;
    // Blocked on the way: sidestep for a moment, the way a person would round a corner.
    const detouring = o.detour !== undefined && tick < o.detour.until;
    const { stuck } = driveNpc(
      this.match,
      o.player,
      o.npc,
      {
        goal,
        speed: s.speed,
        aim,
        fire: sees && shoots && !givesUp,
        aimErrorDegrees: s.aimErrorDegrees,
        strafe: detouring ? (o.detour?.dir ?? 0) : 0,
      },
      this.rng,
    );
    if (stuck && !detouring) {
      o.detour = { dir: this.rng.bool(0.5) ? 1 : -1, until: tick + DETOUR_TICKS };
      o.npc.stillTicks = 0;
    }
  }

  private shootFrom(o: Officer, player: Player, fire: boolean, s: Settings): void {
    const { x, y, z } = player.body;
    driveNpc(
      this.match,
      o.player,
      o.npc,
      {
        speed: 0,
        aim: fire ? { x, y: y + CHEST, z } : undefined,
        fire,
        aimErrorDegrees: s.aimErrorDegrees,
      },
      this.rng,
    );
  }

  /** Where an officer makes for: the player in sight, or their own corner of the area being searched. */
  private whereTo(o: Officer, hunt: Hunt, player: Player, s: Settings): Point {
    if (hunt.search.seen) return player.body;
    const angle = o.player.id * 2.4 + Math.floor(this.match.tick / (this.match.tickRate * 8));
    const radius = SearchArea.radius(hunt.stars, s) * 0.6;
    // The first go to the very place; the others spread out.
    const share = hunt.officers.indexOf(o) === 0 ? 0 : 1;
    return {
      x: hunt.search.x + Math.sin(angle) * radius * share,
      z: hunt.search.z + Math.cos(angle) * radius * share,
    };
  }

  /**
   * Officers keep to the streets: along the one they are on to the target's cross street, then
   * down it. Once the target is in sight (or the officer is off the grid) it is a straight run.
   */
  private route(
    from: { x: number; z: number },
    to: { x: number; z: number },
    sees: boolean,
  ): { x: number; z: number } {
    const city = this.match.map.city;
    if (!city || sees) return { x: to.x, z: to.z };
    const near = (lines: readonly number[], v: number) =>
      lines.reduce((best, l) => (Math.abs(l - v) < Math.abs(best - v) ? l : best), lines[0] ?? v);
    const lineZ = near(city.streetLinesZ, from.z);
    const lineX = near(city.streetLinesX, from.x);
    if (Math.abs(from.z - lineZ) <= ON_STREET) {
      const wx = near(city.streetLinesX, to.x);
      if (Math.abs(from.x - wx) > ARRIVED) return { x: wx, z: lineZ };
    } else if (Math.abs(from.x - lineX) <= ON_STREET) {
      const wz = near(city.streetLinesZ, to.z);
      if (Math.abs(from.z - wz) > ARRIVED) return { x: lineX, z: wz };
    }
    return { x: to.x, z: to.z };
  }
}
