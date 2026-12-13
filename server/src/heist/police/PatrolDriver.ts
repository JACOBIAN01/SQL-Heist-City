import {
  Button,
  roadLines,
  safeSpeed,
  wrap,
  yawOf,
  type CityLayout,
  type InputCommand,
} from '@heist/shared';
import type { Player } from '../../game/Player';
import type { Vehicle } from '../../game/VehicleFleet';
import type { MatchApi } from '../MatchApi';
import type { NpcState } from '../NpcDriver';

type Point = { readonly x: number; readonly z: number };

/** This close (m) to a street's centre line a car is on that street. */
const ON_STREET = 7;
/** Corners are taken at this speed (m/s), braking for them this hard (m/s²). */
const CORNER_SPEED = 7;
const BRAKE = 9;
const STEER_GAIN = 1.8;
/** Something this far ahead (m) in the lane is passed on the other side. */
const PASS_AHEAD = 16;
/** Seconds of going nowhere before it backs up, and for how long it does. */
const STUCK_SECONDS = 0.8;
const BACK_UP_SECONDS = 1.1;

/** A stretch of street to drive: along which line, to where, and whether a corner is at the end of it. */
export interface Leg {
  readonly vertical: boolean;
  readonly line: number;
  readonly to: number;
  readonly corner: boolean;
}

const nearest = (lines: readonly number[], v: number): number =>
  lines.reduce((best, l) => (Math.abs(l - v) < Math.abs(best - v) ? l : best), lines[0] ?? v);

/** The next stretch on the way over the street grid, from one point to another. */
export function nextLeg(city: CityLayout, from: Point, to: Point): Leg {
  const { x: xs, z: zs } = roadLines(city);
  const fx = nearest(xs, from.x);
  const fz = nearest(zs, from.z);
  const onV = Math.abs(from.x - fx) <= ON_STREET;
  const onH = Math.abs(from.z - fz) <= ON_STREET;
  const tx = nearest(xs, to.x);
  const tz = nearest(zs, to.z);
  // The goal is on (or next to) whichever street is closest to it.
  const goalV = Math.abs(to.x - tx) <= Math.abs(to.z - tz);
  if (goalV) {
    if (onV && fx === tx) return { vertical: true, line: tx, to: to.z, corner: false };
    if (onH) return { vertical: false, line: fz, to: tx, corner: true };
    return { vertical: true, line: fx, to: nearest(zs, to.z), corner: true };
  }
  if (onH && fz === tz) return { vertical: false, line: tz, to: to.x, corner: false };
  if (onV) return { vertical: true, line: fx, to: tz, corner: true };
  return { vertical: false, line: fz, to: nearest(xs, to.x), corner: true };
}

/**
 * An officer at the wheel (44.1). It steers with the same commands a player's client sends, so a
 * patrol car obeys the physics, the walls and the prediction that every other car does.
 */
export class PatrolDriver {
  private still = 0;
  private backing = 0;

  constructor(private readonly match: MatchApi) {}

  /** One tick toward `goal`; `direct` when it is in sight and can be driven straight at. */
  drive(
    officer: Player,
    npc: NpcState,
    car: Vehicle,
    goal: Point,
    direct: boolean,
    topSpeed: number,
  ): void {
    const dt = 1 / this.match.tickRate;
    const { state } = car;
    const city = this.match.map.city;
    let aim = goal;
    let speed = topSpeed;
    if (!direct && city) {
      const leg = nextLeg(city, state, goal);
      const along = leg.vertical ? state.z : state.x;
      const left = Math.abs(leg.to - along);
      const dir = leg.to >= along ? 1 : -1;
      const heading = leg.vertical ? { x: 0, z: dir } : { x: dir, z: 0 };
      // Its own side of the road, or the other one to pass whatever is in the way.
      const lane = city.settings.streetWidth / 4;
      const side = (leg.vertical ? -dir : dir) * (this.blocked(car, heading) ? -lane : lane);
      const look = Math.min(left + 1, 6 + 0.5 * Math.abs(state.speed));
      aim = leg.vertical
        ? { x: leg.line + side, z: along + dir * look }
        : { x: along + dir * look, z: leg.line + side };
      if (leg.corner) speed = Math.min(speed, CORNER_SPEED + safeSpeed(left - 4, BRAKE));
    }
    const error = wrap(yawOf({ x: aim.x - state.x, z: aim.z - state.z }) - state.yaw);
    // Turned the wrong way: round it goes, slowly.
    if (Math.abs(error) > 1) speed = Math.min(speed, CORNER_SPEED);
    let throttle = clamp((speed - state.speed) * 0.6);
    let steer = -clamp(STEER_GAIN * error);

    this.still = Math.abs(state.speed) < 0.5 ? this.still + dt : 0;
    if (this.still > STUCK_SECONDS) [this.backing, this.still] = [BACK_UP_SECONDS, 0];
    if (this.backing > 0) {
      this.backing -= dt;
      throttle = -1;
      steer = -steer;
    }
    this.send(officer, npc, throttle, steer, false);
  }

  /** On the brake until it stands. */
  brake(officer: Player, npc: NpcState, car: Vehicle): void {
    this.still = 0;
    this.send(officer, npc, clamp(-car.state.speed), 0, Math.abs(car.state.speed) < 4);
  }

  private blocked(car: Vehicle, heading: Point): boolean {
    for (const other of this.match.garage.all()) {
      if (other === car) continue;
      const dx = other.state.x - car.state.x;
      const dz = other.state.z - car.state.z;
      const ahead = dx * heading.x + dz * heading.z;
      if (ahead <= 0 || ahead > PASS_AHEAD) continue;
      if (Math.abs(dx * -heading.z + dz * heading.x) < 2) return true;
    }
    return false;
  }

  private send(
    officer: Player,
    npc: NpcState,
    throttle: number,
    steer: number,
    handbrake: boolean,
  ): void {
    const commands: InputCommand[] = [];
    const n = Math.max(1, Math.round(60 / this.match.tickRate));
    for (let i = 0; i < n; i++)
      commands.push({
        seq: (npc.seq = (npc.seq + 1) & 0xffff),
        moveX: Math.round(127 * steer),
        moveY: Math.round(127 * throttle),
        yaw: officer.yaw,
        pitch: 0,
        buttons: handbrake ? Button.Jump : 0,
        viewLagMs: 0,
      });
    this.match.drive(officer, commands);
  }
}

const clamp = (v: number): number => Math.max(-1, Math.min(1, v));
