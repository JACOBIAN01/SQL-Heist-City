import type { HeistSettings, ParkedCar } from '@heist/shared';
import type { Player } from '../game/Player';
import type { MatchApi } from './MatchApi';

type Settings = HeistSettings['opening'];

/** What the opening does to the rest of the heist. */
export interface OpeningHooks {
  /** Puts cash in the player's pocket. */
  give(player: Player, cash: number): void;
  /** The police are after them from the first second. */
  wanted(player: Player): void;
  /** The car goes the way of a patrol car once it is left behind. */
  adopt(carId: number): void;
}

/** A getaway car is fast, and there is one of it. */
const CAR = { kind: 'sports', variant: 0 } as const;
/** Road this clear behind and ahead (m) of the car, and this much of it left to drive. */
const CLEAR_BEHIND = 9;
const CLEAR_AHEAD = 28;
const RUN = 70;

/**
 * The first minute of somebody new (Phase 46.1): not a spawn point and a wall of text, but the
 * wheel of a car that is already moving, a little cash to get home with and the police behind.
 * The client asks for it once for each new player; the server decides whether it can be had.
 */
export class Opening {
  /** Who has had theirs, for the whole match (a reload does not bring another bag of cash). */
  private readonly had = new Set<string>();
  /** Openings still on the road: the tick each one's place is free again. */
  private busy: number[] = [];

  constructor(
    private readonly match: MatchApi,
    private readonly settings: () => Settings,
    private readonly hooks: OpeningHooks,
    private readonly active: () => boolean,
  ) {}

  /** Starts the getaway; false when this player, this moment or this map cannot have one. */
  start(player: Player): boolean {
    const s = this.settings();
    const { match } = this;
    if (!s.enabled || !this.active() || this.had.has(player.key) || !match.map.city) return false;
    if (!player.alive || player.vehicleId !== 0 || player.cash > 0 || player.banked > 0)
      return false;
    if (player.isCop) return false;
    this.busy = this.busy.filter((until) => until > match.tick);
    if (this.busy.length >= s.slots) return false;
    const at = this.road(player);
    if (!at) return false;
    const car = match.garage.addPatrol(at);
    car.siren = false;
    match.teleport(player, at.x, 0, at.z);
    if (!match.garage.board(player, car)) return false;
    car.state.speed = Math.min(s.speed, car.spec.maxSpeed);
    this.had.add(player.key);
    this.busy.push(match.tick + Math.ceil(s.seconds * match.tickRate));
    this.hooks.adopt(car.id);
    this.hooks.give(player, s.cash);
    this.hooks.wanted(player);
    const home = this.safehouse(at);
    match.sendJson(player, { t: 'opening', cash: s.cash, ...(home ? { to: home } : {}) });
    return true;
  }

  private safehouse(from: { x: number; z: number }): { x: number; z: number } | undefined {
    let best: { x: number; z: number } | undefined;
    let near = Infinity;
    for (const a of this.match.map.anchors ?? []) {
      if (a.kind !== 'safehouse') continue;
      const d = Math.hypot(a.x - from.x, a.z - from.z);
      if (d < near) {
        near = d;
        best = { x: a.x, z: a.z };
      }
    }
    return best;
  }

  /** A free stretch of the right-hand lane near the player, heading for a safehouse if possible. */
  private road(player: Player): ParkedCar | undefined {
    const city = this.match.map.city;
    if (!city) return undefined;
    const lane = city.settings.streetWidth / 4;
    const { x, z } = player.body;
    const nearest = (lines: readonly number[], v: number) =>
      lines.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a), lines[0] ?? 0);
    const edge = Math.max(...city.streetLinesX.map(Math.abs), ...city.streetLinesZ.map(Math.abs));
    let best: ParkedCar | undefined;
    let score = -Infinity;
    for (const vertical of [true, false])
      for (const dir of [1, -1])
        for (const along of [0, 24, -24, 48, -48]) {
          const line = nearest(vertical ? city.streetLinesX : city.streetLinesZ, vertical ? x : z);
          const start = (vertical ? z : x) + along;
          if (edge - start * dir < RUN || Math.abs(start) > edge) continue;
          const across = line + (vertical ? -dir : dir) * lane;
          const spot = {
            x: vertical ? across : start,
            z: vertical ? start : across,
            // Yaw 0 faces −z, and turns to the left.
            yaw: vertical ? (dir > 0 ? Math.PI : 0) : dir > 0 ? -Math.PI / 2 : Math.PI / 2,
            ...CAR,
          };
          if (!this.clear(spot, vertical, dir)) continue;
          const home = this.safehouse(spot);
          const toward = home ? (vertical ? home.z - start : home.x - start) * dir : 0;
          const value = Math.min(toward, 120) - Math.abs(along) * 0.5;
          if (value > score) {
            score = value;
            best = spot;
          }
        }
    return best;
  }

  private clear(spot: ParkedCar, vertical: boolean, dir: number): boolean {
    for (const car of this.match.garage.all()) {
      const dx = car.state.x - spot.x;
      const dz = car.state.z - spot.z;
      const ahead = (vertical ? dz : dx) * dir;
      const aside = Math.abs(vertical ? dx : dz);
      if (aside < 2.4 && ahead > -CLEAR_BEHIND && ahead < CLEAR_AHEAD) return false;
    }
    return true;
  }
}
