import {
  createVehicle,
  headingOf,
  laneCentre,
  laneGoing,
  mayEnter,
  roadLines,
  safeSpeed,
  signalAt,
  STOP_LINE,
  turnLeft,
  turnRight,
  wrap,
  yawOf,
  type CityLayout,
  type DriveControls,
  type GameMap,
  type Lane,
  type Rng,
  type TrafficSettings,
} from '@heist/shared';
import type { Player } from './Player';
import type { Vehicle, VehicleFleet } from './VehicleFleet';

/** What the city itself drives. */
const TRAFFIC_KINDS = ['sedan', 'sports', 'suv'] as const;
/** Where a car gives way to the highway, before the junction (m). At a light it is {@link STOP_LINE}. */
const GIVE_WAY = 1.5;
/** Cars and people within this many metres ahead are in the way; people also this far to the side. */
const LOOK_AHEAD = 16;
const LANE_HALF_WIDTH = 2.2;
/** A car this near (m) on the highway keeps others from coming out onto it. */
const HIGHWAY_GAP = 30;
/** Cars coming the other way this near (m) to the junction go before one that turns left. */
const ONCOMING = 18;
/** A car comes back onto the road at least this far (m) from anybody: the haze hides it. */
const REJOIN_FROM = 135;
/** How a car takes a corner: this fast (m/s), in a curve about this wide (m). */
const TURN_SPEED = 4.5;
const TURN_RADIUS = 4.5;
/** Two cars nose to nose wait this long (s), then one backs up for as long as this. */
const STANDOFF_SECONDS = 4;
const BACK_UP_SECONDS = 1.2;
const STANDOFF_RANGE = 9;
const NUDGE_SECONDS = 9;
/** The most (m) it moves over to pass one, and how long (s) it waits behind one it cannot pass. */
const ROOM_TO_PASS = 1.9;
const GIVE_UP_SECONDS = 6;
/** Room (m) a car leaves beside another it passes. */
const PASSING = 0.15;
const STEER_GAIN = 1.6;
/** A car that has not moved for this long (outside a light or a queue) is put back on the road. */
const STUCK_SECONDS = 20;
/** Speed lost in one tick that counts as hitting something. */
const CRASH_DROP = 4;

/** On a street a car keeps this far (m) from the centre line: clear of the cars parked at the kerb. */
const STREET_LANE = 2.6;

/** How far a lane's centre is from the middle of its road, m. */
export function laneOffset(city: CityLayout, lane: Lane): number {
  const { outskirts } = city;
  const last = roadLines(city)[lane.vertical ? 'x' : 'z'].length - 1;
  if (outskirts && (lane.line === 0 || lane.line === last)) return outskirts.roadWidth / 4;
  return Math.min(STREET_LANE, city.settings.streetWidth / 4);
}

interface Driver {
  readonly car: Vehicle;
  lane: Lane;
  /** The junction (i, j) the car is heading for, and what it plans to do there. */
  turn: 'straight' | 'left' | 'right' | undefined;
  turnFor: string;
  crashedUntil: number;
  stillSince: number;
  /** Backing up until then, to let another car out. */
  backUntil: number;
  /** Edging forward until then, whatever stands in front. */
  nudgeUntil: number;
  /** How far (m) it keeps toward the middle of the road, to pass a car left in its lane. */
  around: number;
  /** A car left standing blocks the lane altogether. */
  blocked: boolean;
  lastSpeed: number;
}

/**
 * The city's traffic (Phase 29.2): cars that drive themselves. Each keeps to the right-hand lane
 * of a street, slows for the car or person in front, stops at a red light, takes a turn at some
 * junctions, and stands still for a few seconds after a crash. They use the same physics as a
 * player's car, so the server's cars and the clients' pictures agree, and they only move while a
 * player is near. A player who takes the wheel of one makes it an ordinary car.
 *
 * Pattern: Strategy-free controller — Why: the rules of the road are pure functions in shared/
 * (lanes, turns, signals, stopping distance); this class only reads the world and applies them.
 */
export class TrafficSystem {
  private readonly drivers: Driver[] = [];
  private readonly lines: { x: readonly number[]; z: readonly number[] };
  /** Set when a highway runs round the city: the first and last of `lines` are it. */
  private readonly highway: { readonly half: number } | undefined;

  constructor(
    private readonly fleet: VehicleFleet,
    private readonly city: CityLayout,
    private readonly settings: () => TrafficSettings,
    private readonly rng: Rng,
    private readonly tickSeconds: number,
  ) {
    this.lines = roadLines(city);
    this.highway = city.outskirts && { half: city.outskirts.roadWidth / 2 };
    this.populate(settings().count);
  }

  get count(): number {
    return this.drivers.length;
  }

  /** Puts `count` cars on lanes, well apart from one another. */
  private populate(count: number): void {
    const homes: { x: number; z: number }[] = [];
    for (let n = 0, tries = 0; n < count && tries < count * 40; tries++) {
      const lane = this.randomLane();
      const along = this.randomAlong();
      const centre = this.centreOf(lane);
      const at = lane.vertical ? { x: centre, z: along } : { x: along, z: centre };
      if (homes.some((h) => Math.hypot(h.x - at.x, h.z - at.z) < 14)) continue;
      homes.push(at);
      const v = headingOf(lane);
      const car = this.fleet.addTraffic({
        x: at.x,
        z: at.z,
        yaw: yawOf(v),
        kind: TRAFFIC_KINDS[this.rng.int(0, TRAFFIC_KINDS.length - 1)] as 'sedan',
        variant: this.rng.int(0, 7),
      });
      this.drivers.push({
        car,
        lane,
        turn: undefined,
        turnFor: '',
        crashedUntil: 0,
        stillSince: -1,
        backUntil: 0,
        nudgeUntil: 0,
        around: 0,
        blocked: false,
        lastSpeed: 0,
      });
      n++;
    }
  }

  private randomLane(): Lane {
    const vertical = this.rng.bool(0.5);
    const lines = vertical ? this.lines.x : this.lines.z;
    return { vertical, line: this.rng.int(0, lines.length - 1), dir: this.rng.bool(0.5) ? 1 : -1 };
  }

  private randomAlong(): number {
    const reach = this.reach - 20;
    return this.rng.next() * 2 * reach - reach;
  }

  /** How far from the middle the roads go, m. */
  private get reach(): number {
    const { outskirts, halfSize } = this.city;
    return outskirts ? outskirts.road + outskirts.roadWidth / 2 : halfSize;
  }

  private centreOf(lane: Lane): number {
    return laneCentre(lane, this.lines, laneOffset(this.city, lane));
  }

  /** Whether one of the lines is the highway. */
  private isHighway(vertical: boolean, line: number): boolean {
    if (!this.highway) return false;
    return line === 0 || line === (vertical ? this.lines.x : this.lines.z).length - 1;
  }

  /** Every tick, for the cars near a player. `time` is match seconds. */
  tick(map: GameMap, players: Iterable<Player>, time: number): void {
    const s = this.settings();
    const watchers = [...players].filter((p) => !p.isDummy);
    let moved = false; // one a tick is plenty
    for (const d of this.drivers) {
      const car = d.car;
      if (car.driver !== 0) car.ai = false; // a player took the wheel: it is theirs now
      if (!car.ai) continue;
      if (car.burnsUntil !== 0) {
        // On fire: stop, and wait for the bang.
        this.fleet.driveTick(
          car,
          { throttle: 0, steer: 0, handbrake: true },
          map,
          this.tickSeconds,
        );
        continue;
      }
      if (
        !watchers.some(
          (p) => Math.hypot(p.body.x - car.state.x, p.body.z - car.state.z) <= s.activeRange,
        )
      ) {
        if (!moved) moved = this.rejoin(d, watchers, s.activeRange);
        continue;
      }
      this.drive(d, map, watchers, time, s);
    }
  }

  /**
   * A car nobody is near joins the road again where somebody is: far enough off to come out of the
   * haze. The same few cars keep every street with people on it busy.
   */
  private rejoin(d: Driver, people: readonly Player[], range: number): boolean {
    if (people.length === 0 || d.car.wrecked) return false;
    const lane = this.randomLane();
    const centre = this.centreOf(lane);
    const along = this.randomAlong();
    const at = lane.vertical ? { x: centre, z: along } : { x: along, z: centre };
    const nearest = Math.min(...people.map((p) => Math.hypot(p.body.x - at.x, p.body.z - at.z)));
    if (nearest < Math.min(REJOIN_FROM, range * 0.8) || nearest > range) return false;
    for (const other of this.fleet.all())
      if (Math.hypot(other.state.x - at.x, other.state.z - at.z) < 10) return false;
    Object.assign(d.car.state, createVehicle(at.x, at.z, yawOf(headingOf(lane))));
    Object.assign(d, { lane, turn: undefined, turnFor: '', crashedUntil: 0, stillSince: -1 });
    Object.assign(d, { backUntil: 0, lastSpeed: 0 });
    return true;
  }

  private drive(
    d: Driver,
    map: GameMap,
    people: readonly Player[],
    time: number,
    s: TrafficSettings,
  ): void {
    const car = d.car;
    const st = car.state;
    // Something hit us since our last move (another car's drive shoves us): that is a crash too.
    if (d.lastSpeed - st.speed > CRASH_DROP && time >= d.crashedUntil)
      d.crashedUntil = time + s.crashSeconds;
    // A crash: stand still with the brake on until the time is up.
    if (time < d.crashedUntil) {
      this.fleet.driveTick(car, { throttle: 0, steer: 0, handbrake: true }, map, this.tickSeconds);
      d.lastSpeed = st.speed;
      return;
    }
    const heading = headingOf(d.lane);
    const along = d.lane.vertical ? st.z : st.x;
    const across = d.lane.vertical ? st.x : st.z;
    const centre = this.centreOf(d.lane);
    const half = car.spec.length / 2;

    // The junction ahead, and how far its stop line is.
    const crossings = d.lane.vertical ? this.lines.z : this.lines.x;
    const index = this.nextCrossing(crossings, along, d.lane.dir);
    const fast = this.isHighway(d.lane.vertical, d.lane.line);
    let target = fast ? s.highwaySpeed : s.cruiseSpeed;
    if (index === undefined) {
      // The end of the street: turn round into the other lane of it.
      if (Math.abs(along) > this.reach - 14) this.uTurn(d);
    } else {
      const at = crossings[index] as number;
      const toCentre = (at - along) * d.lane.dir;
      const crossesHighway = this.isHighway(!d.lane.vertical, index);
      const crossHalf =
        crossesHighway && this.highway ? this.highway.half : this.city.settings.streetWidth / 2;
      const gap = toCentre - crossHalf - half - (crossesHighway ? GIVE_WAY : STOP_LINE.stop);
      const i = d.lane.vertical ? d.lane.line : index;
      const j = d.lane.vertical ? index : d.lane.line;
      const key = `${i},${j}`;
      if (d.turnFor !== key) {
        d.turnFor = key;
        d.turn = this.chooseTurn(i, j, d.lane);
      }
      // The highway has no lights: whoever comes out of a street waits for a gap in it.
      const go = fast
        ? true
        : crossesHighway
          ? this.gapInHighway(d, i, j)
          : // Numbered as if there were no highway, so a street's lights do not depend on one.
            mayEnter(d.lane, signalAt(time, i - this.ring, j - this.ring, s)) &&
            this.junctionFree(d, i, j);
      // A red light (or a clearing junction) stops the car at the line; one already in the junction goes on.
      if (!go && gap > -half) target = Math.min(target, safeSpeed(gap, s.comfortBrake));
      // Into a turn slowly, and early enough to come out of it in the new lane.
      const turnsIn = d.turn === 'straight' ? 0 : toCentre + this.turnDepth(d, i, j) - TURN_RADIUS;
      if (d.turn !== 'straight')
        target = Math.min(target, TURN_SPEED + safeSpeed(turnsIn, s.comfortBrake));
      // At the middle of the junction the car takes its turn onto the new street's lane.
      if (turnsIn <= 0 && d.turn && d.turn !== 'straight') this.turnAt(d, i, j);
    }
    const held = target < 1;
    const limit = this.followLimit(d, heading, people, s);
    // Nothing else helped: it edges past, touching if it must.
    if (!held && d.stillSince >= 0 && time - d.stillSince > NUDGE_SECONDS) d.nudgeUntil = time + 2;
    target = Math.min(target, time < d.nudgeUntil && !this.someoneNear(d, people) ? 2.5 : limit);

    // Steer for a point ahead on the lane; the throttle chases the target speed.
    const look = 4 + 0.6 * Math.abs(st.speed);
    // Round what stands in the lane, slowly; or back the way it came when there is no way round.
    const middle = (d.lane.vertical ? this.lines.x : this.lines.z)[d.lane.line] as number;
    const line = centre + Math.sign(middle - centre) * d.around;
    if (d.around > 0 && Math.abs(across - line) > 0.4) target = Math.min(target, 3);
    if (d.blocked && d.stillSince >= 0 && time - d.stillSince > GIVE_UP_SECONDS) this.uTurn(d);
    const aim = d.lane.vertical
      ? { x: line, z: along + d.lane.dir * look }
      : { x: along + d.lane.dir * look, z: line };
    const want = yawOf({ x: aim.x - st.x, z: aim.z - st.z });
    const error = wrap(want - st.yaw);
    const controls: DriveControls = {
      throttle: Math.max(-1, Math.min(1, (target - st.speed) * 0.8)),
      steer: -Math.max(-1, Math.min(1, STEER_GAIN * error)),
      handbrake: false,
    };
    if (this.backsUp(d, heading, time)) {
      this.fleet.driveTick(car, { ...controls, throttle: -0.6 }, map, this.tickSeconds);
      d.lastSpeed = st.speed;
      return;
    }
    const before = st.speed;
    this.fleet.driveTick(car, controls, map, this.tickSeconds);
    // Hitting something takes speed away that the throttle did not ask to lose.
    if (before - st.speed > CRASH_DROP && controls.throttle >= -0.2)
      d.crashedUntil = time + s.crashSeconds;
    this.watchForStuck(d, map, people, time);
    d.lastSpeed = st.speed;
  }

  /** The next junction in the direction of travel, ahead of the car's middle. */
  private nextCrossing(lines: readonly number[], along: number, dir: 1 | -1): number | undefined {
    let best: number | undefined;
    lines.forEach((value, i) => {
      const ahead = (value - along) * dir;
      if (
        ahead > -this.city.settings.streetWidth / 2 &&
        (best === undefined || ahead < ((lines[best] as number) - along) * dir)
      )
        best = i;
    });
    return best;
  }

  /** What to do at a junction: mostly straight on, sometimes left or right where there is a street. */
  private chooseTurn(i: number, j: number, lane: Lane): 'straight' | 'left' | 'right' {
    const here = headingOf(lane);
    // The road goes on that way unless this junction is the last one on it.
    const exists = (v: { x: number; z: number }): boolean =>
      i + v.x >= 0 &&
      i + v.x < this.lines.x.length &&
      j + v.z >= 0 &&
      j + v.z < this.lines.z.length;
    const options: ('straight' | 'left' | 'right')[] = [];
    if (exists(here)) options.push('straight', 'straight', 'straight');
    if (exists(turnLeft(here))) options.push('left');
    if (exists(turnRight(here))) options.push('right');
    return options[this.rng.int(0, options.length - 1)] as 'straight';
  }

  /** Whether the car is making room: it stood nose to nose with another for too long. */
  private backsUp(d: Driver, heading: { x: number; z: number }, time: number): boolean {
    if (time < d.backUntil) return true;
    const st = d.car.state;
    if (d.stillSince < 0 || time - d.stillSince < STANDOFF_SECONDS) return false;
    for (const { car, stillSince, lane } of this.drivers) {
      if (car === d.car || stillSince < 0) continue;
      const dx = car.state.x - st.x;
      const dz = car.state.z - st.z;
      if (Math.hypot(dx, dz) > STANDOFF_RANGE || dx * heading.x + dz * heading.z <= 0) continue;
      // In a queue everybody faces one way: that is waiting, not a standoff.
      if (lane.vertical === d.lane.vertical && lane.dir === d.lane.dir) continue;
      if (car.id > d.car.id) continue;
      d.backUntil = time + BACK_UP_SECONDS;
      d.stillSince = time + BACK_UP_SECONDS;
      return true;
    }
    return false;
  }

  private someoneNear(d: Driver, people: readonly Player[]): boolean {
    return people.some(
      (p) =>
        p.alive &&
        p.vehicleId === 0 &&
        Math.hypot(p.body.x - d.car.state.x, p.body.z - d.car.state.z) < 6,
    );
  }

  /** The lane a turning car comes out in. */
  private laneAfter(d: Driver, i: number, j: number): Lane {
    const here = headingOf(d.lane);
    return laneGoing(d.turn === 'left' ? turnLeft(here) : turnRight(here), i, j);
  }

  /** How far beyond the middle of the junction that lane is (a right turn's is before it). */
  private turnDepth(d: Driver, i: number, j: number): number {
    const next = this.laneAfter(d, i, j);
    const middle = (d.lane.vertical ? this.lines.z[j] : this.lines.x[i]) as number;
    return (this.centreOf(next) - middle) * d.lane.dir;
  }

  private turnAt(d: Driver, i: number, j: number): void {
    d.lane = this.laneAfter(d, i, j);
    // Through this junction now: the next choice is at the next one.
    d.turn = 'straight';
    d.turnFor = `${i},${j}`;
  }

  private get ring(): number {
    return this.highway ? 1 : 0;
  }

  /**
   * Nothing stands across the junction, and a car turning left lets the ones coming the other way
   * go first. Without this two cars meet in the middle and neither can ever move again.
   */
  private junctionFree(d: Driver, i: number, j: number): boolean {
    const x = this.lines.x[i] as number;
    const z = this.lines.z[j] as number;
    const v = headingOf(d.lane);
    const box = this.city.settings.streetWidth / 2 + 1;
    for (const { car, turn } of this.drivers) {
      if (car === d.car) continue;
      const dx = car.state.x - x;
      const dz = car.state.z - z;
      const along = dx * v.x + dz * v.z;
      const across = Math.abs(dx * -v.z + dz * v.x);
      if (across > box || Math.abs(along) > ONCOMING) continue;
      // Which way it faces: 1 the way we go, −1 toward us.
      const facing = -Math.sin(car.state.yaw) * v.x - Math.cos(car.state.yaw) * v.z;
      const inside = Math.abs(along) <= box;
      if (inside && Math.abs(facing) < 0.8) return false; // turning or crossing
      // Two that both turn left pass in front of each other; one stuck in a queue is not coming.
      const coming = Math.abs(car.state.speed) > 1 || along < box + 4.5 + STOP_LINE.stop;
      if (d.turn === 'left' && turn !== 'left' && along > 0 && facing < -0.8 && coming)
        return false;
    }
    return true;
  }

  /** Nobody on the highway is about to pass the junction a street joins it at. */
  private gapInHighway(d: Driver, i: number, j: number): boolean {
    const x = this.lines.x[i] as number;
    const z = this.lines.z[j] as number;
    const half = this.highway?.half ?? 0;
    for (const car of this.fleet.all()) {
      if (car === d.car || Math.abs(car.state.speed) < 2) continue;
      // Along the highway, and across it.
      const along = d.lane.vertical ? car.state.x - x : car.state.z - z;
      const across = d.lane.vertical ? car.state.z - z : car.state.x - x;
      if (Math.abs(across) > half || Math.abs(along) > HIGHWAY_GAP) continue;
      return false;
    }
    return true;
  }

  private uTurn(d: Driver): void {
    d.lane = { ...d.lane, dir: d.lane.dir === 1 ? -1 : 1 };
    d.turn = undefined;
    d.turnFor = '';
  }

  /** The highest speed that still lets the car stop behind whatever is in front of it. */
  private followLimit(
    d: Driver,
    heading: { x: number; z: number },
    people: readonly Player[],
    s: TrafficSettings,
  ): number {
    const car = d.car;
    const reach = car.spec.length / 2;
    let nearest = Infinity;
    d.around = 0;
    d.blocked = false;
    const consider = (x: number, z: number, radius: number, beside: number) => {
      const dx = x - car.state.x;
      const dz = z - car.state.z;
      const ahead = dx * heading.x + dz * heading.z;
      const side = Math.abs(dx * -heading.z + dz * heading.x);
      if (ahead <= 0 || ahead > LOOK_AHEAD + radius || side > beside) return;
      nearest = Math.min(nearest, ahead - reach - radius);
    };
    for (const other of this.fleet.all()) {
      if (other === car) continue;
      // How wide it is as seen from here: a parked car is narrow, one across the road is long.
      const abandoned = !other.ai && other.driver === 0;
      const turned = other.state.yaw - car.state.yaw;
      const halfLength = other.spec.length / 2;
      const halfWidth = other.spec.width / 2;
      const c = Math.abs(Math.cos(turned));
      const sn = Math.abs(Math.sin(turned));
      const beside = car.spec.width / 2 + c * halfWidth + sn * halfLength + PASSING;
      const radius = c * halfLength + sn * halfWidth;
      if (abandoned && this.roundIt(d, heading, other, radius, beside)) continue;
      const before = nearest;
      consider(other.state.x, other.state.z, radius, beside);
      if (abandoned && nearest < before) d.blocked = true;
    }
    for (const p of people)
      if (p.alive && p.vehicleId === 0) consider(p.body.x, p.body.z, 0.4, LANE_HALF_WIDTH);
    return nearest === Infinity ? s.cruiseSpeed : safeSpeed(nearest - 2, s.comfortBrake);
  }

  /**
   * Whether a car left standing in the way can be passed without leaving our side of the road; if
   * so, how far toward the middle we have to keep is noted.
   */
  private roundIt(
    d: Driver,
    heading: { x: number; z: number },
    other: Vehicle,
    radius: number,
    beside: number,
  ): boolean {
    const st = d.car.state;
    const ahead = (other.state.x - st.x) * heading.x + (other.state.z - st.z) * heading.z;
    if (ahead < -radius - d.car.spec.length / 2 || ahead > LOOK_AHEAD + radius) return true;
    // Measured from the lane, not from the car: it may be part of the way round already.
    const centre = this.centreOf(d.lane);
    const middle = (d.lane.vertical ? this.lines.x : this.lines.z)[d.lane.line] as number;
    const toMiddle = Math.sign(middle - centre);
    const off = ((d.lane.vertical ? other.state.x : other.state.z) - centre) * toMiddle;
    const need = off + beside;
    if (need <= 0) return true;
    if (need > ROOM_TO_PASS) return false;
    d.around = Math.max(d.around, need);
    return true;
  }

  /** A car that is going nowhere is put back on its lane, where nobody is looking. */
  private watchForStuck(d: Driver, map: GameMap, people: readonly Player[], time: number): void {
    const st = d.car.state;
    if (Math.abs(st.speed) > 0.3) {
      d.stillSince = -1;
      return;
    }
    if (d.stillSince < 0) d.stillSince = time;
    if (time - d.stillSince < STUCK_SECONDS) return;
    // Only out of sight: nobody sees a car vanish.
    if (people.some((p) => Math.hypot(p.body.x - st.x, p.body.z - st.z) < 60)) return;
    const centre = this.centreOf(d.lane);
    if (d.lane.vertical) st.x = centre;
    else st.z = centre;
    st.yaw = yawOf(headingOf(d.lane));
    st.speed = 0;
    d.stillSince = -1;
    void map;
  }
}
