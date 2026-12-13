import { inTheAir, type HeistSettings, type Ramp } from '@heist/shared';
import type { Player } from '../game/Player';
import type { Vehicle } from '../game/VehicleFleet';
import type { MatchApi } from './MatchApi';

type Settings = HeistSettings['stunts'];

interface Flight {
  readonly car: Vehicle;
  readonly ramp: Ramp | undefined;
  readonly x: number;
  readonly z: number;
}

/** A car leaving the ground this close (m) to a ramp's end came off that ramp. */
const OFF_THE_END = 4;
/** Coming down sideways faster than this (m/s) or slower ahead than that is a crash, not a landing. */
const STRAIGHT = 4;
const STILL_ROLLING = 6;

/**
 * Jumps off the ramps round the city (Phase 47.3). Whoever is at the wheel when a car leaves a
 * ramp and comes down again in one piece, far enough off, is paid: each ramp once a round, and
 * something on top for all of them, so there is a reason to find the next one and none to
 * drive over the same one all day.
 */
export class StuntSystem {
  private readonly flying = new Map<number, Flight>();
  /** Ramps landed this round, by player key. */
  private readonly landed = new Map<string, Set<string>>();

  constructor(
    private readonly match: MatchApi,
    private readonly settings: () => Settings,
    private readonly pay: (player: Player, cash: number) => void,
    private readonly active: () => boolean,
  ) {}

  onTick(): void {
    const ramps = this.match.map.ground?.ramps;
    const s = this.settings();
    if (!ramps || !s.enabled || !this.active()) return;
    for (const player of this.match.playerList()) {
      if (player.isDummy) continue;
      const car = player.vehicleId ? this.match.garage.get(player.vehicleId) : undefined;
      const flight = this.flying.get(player.id);
      if (!car || car.driver !== player.id || flight?.car.id !== car.id) {
        this.flying.delete(player.id);
        if (!car || car.driver !== player.id) continue;
      }
      const { state } = car;
      if (inTheAir(state, this.match.map)) {
        if (!flight)
          this.flying.set(player.id, {
            car,
            ramp: ramps.find((r) => leaves(r, state.x, state.z)),
            x: state.x,
            z: state.z,
          });
      } else if (flight) {
        this.flying.delete(player.id);
        this.land(player, flight, s, ramps.length);
      }
    }
  }

  /** A new round: every ramp pays again. */
  reset(): void {
    this.flying.clear();
    this.landed.clear();
  }

  forget(player: Player): void {
    this.flying.delete(player.id);
  }

  private land(player: Player, flight: Flight, s: Settings, total: number): void {
    const { ramp, car } = flight;
    const { state } = car;
    if (!ramp || car.wrecked || car.burnsUntil !== 0) return;
    if (Math.abs(state.slide) > STRAIGHT || Math.abs(state.speed) < STILL_ROLLING) return;
    const metres = Math.round(Math.hypot(state.x - flight.x, state.z - flight.z));
    if (metres < s.minMetres) return;
    let done = this.landed.get(player.key);
    if (!done) this.landed.set(player.key, (done = new Set()));
    const first = !done.has(ramp.id);
    done.add(ramp.id);
    const cash = first ? s.cash + (done.size === total ? s.allBonus : 0) : 0;
    if (cash > 0) this.pay(player, cash);
    this.match.sendJson(player, { t: 'stunt', metres, cash, done: done.size, of: total });
  }
}

/** Whether (x, z) is just off the high end of a ramp. */
function leaves(r: Ramp, x: number, z: number): boolean {
  const { minX, maxX, minZ, maxZ } = r.rect;
  const endX = r.dirX > 0 ? maxX : r.dirX < 0 ? minX : (minX + maxX) / 2;
  const endZ = r.dirZ > 0 ? maxZ : r.dirZ < 0 ? minZ : (minZ + maxZ) / 2;
  const half = (r.dirX !== 0 ? maxZ - minZ : maxX - minX) / 2 + 1;
  const along = Math.abs((x - endX) * r.dirX + (z - endZ) * r.dirZ);
  const aside = Math.abs((x - endX) * r.dirZ) + Math.abs((z - endZ) * r.dirX);
  return along <= OFF_THE_END && aside <= half;
}
