import type { MovementSettings } from '../config/movement';
import type { VehicleSpec } from '../config/vehicles';
import { colliderGridFor } from '../world/ColliderGrid';
import { groundAt } from '../world/ground';
import { rayAabb } from '../world/rayAabb';
import type { Aabb, GameMap } from '../world/map';
import { Button, hasButton, type InputCommand } from './input';
import { bodyHeight, type BodyState } from './movement';

/** Where a car is and how it moves. Plain data, so it can be copied, replayed and sent. */
export interface VehicleState {
  x: number;
  /** Height of its wheels, m: the ground's, or more while it is in the air (47.3). */
  y: number;
  z: number;
  /** Radians; 0 faces −z, like a player. */
  yaw: number;
  /** Along the car's forward, m/s; negative in reverse. */
  speed: number;
  /** Front-wheel angle, rad; positive turns left (counter-clockwise from above). */
  steer: number;
  /** Sideways, m/s; positive slides to the car's right. 0 while the tyres hold. */
  slide: number;
  /** Going up (or down), m/s: the climb on a slope, the flight off the end of one. 0 on the flat. */
  vy: number;
}

export function createVehicle(x: number, z: number, yaw = 0): VehicleState {
  return { x, y: 0, z, yaw, speed: 0, steer: 0, slide: 0, vy: 0 };
}

/** Higher above the ground than this (m), the wheels touch nothing. */
const AIRBORNE = 0.05;

/** Whether the car is off the ground. */
export const inTheAir = (car: VehicleState, map: GameMap): boolean =>
  car.y > AIRBORNE && car.y - groundAt(map, car.x, car.z) > AIRBORNE;

/** What a driver asks for this step, from the same input a player sends on foot. */
export interface DriveControls {
  /** −1 (reverse / brake) … 1 (throttle). */
  readonly throttle: number;
  /** −1 (left) … 1 (right). */
  readonly steer: number;
  readonly handbrake: boolean;
}

/** On foot, W/S and A/D move; in a car they are throttle and steering, and Jump is the handbrake. */
export function controlsOf(cmd: InputCommand): DriveControls {
  return {
    throttle: cmd.moveY / 127,
    steer: cmd.moveX / 127,
    handbrake: hasButton(cmd.buttons, Button.Jump),
  };
}

const flats = new WeakMap<VehicleSpec, VehicleSpec>();

/** How a car handles on flat tyres (44.5): half as fast, and it slides where it used to grip. */
export function onFlatTyres(spec: VehicleSpec): VehicleSpec {
  let flat = flats.get(spec);
  if (!flat) {
    flat = {
      ...spec,
      maxSpeed: spec.maxSpeed * 0.5,
      accel: spec.accel * 0.6,
      grip: spec.grip * 0.5,
    };
    flats.set(spec, flat);
  }
  return flat;
}

/** Boxes lower than this pass under the car (kerbs); taller ones stop it. */
export const VEHICLE_CLEARANCE = 0.3;
/** Boxes starting above this pass over it (it is under them). */
const VEHICLE_ROOF = 1.4;
const MAX_PUSHES = 4;
/** Hits squarer than this (cosine) bounce the car back; shallower ones scrape along the wall. */
const HEAD_ON = 0.7;
/** How fast a scrape slows the car, per second at a square-on scrape. */
const SCRAPE = 3;
const EPS = 1e-6;

const toward = (value: number, target: number, step: number) =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step);

/**
 * One fixed step of driving: pedals and steering, a bicycle model for the
 * turn, then collisions of the car's footprint against the map. Pure and
 * deterministic like stepBody, so the server can run it authoritatively and
 * a client can predict it. Returns how much speed (m/s) a knock took, 0 for none.
 */
export function stepVehicle(
  car: VehicleState,
  controls: DriveControls,
  dt: number,
  map: GameMap,
  spec: VehicleSpec,
): number {
  if (inTheAir(car, map)) {
    // Nothing to push against: it flies the way it was going, nose and all, until it lands.
    car.x += (-Math.sin(car.yaw) * car.speed + Math.cos(car.yaw) * car.slide) * dt;
    car.z += (-Math.cos(car.yaw) * car.speed - Math.sin(car.yaw) * car.slide) * dt;
    const knock = collide(car, map, spec, dt);
    rideGround(car, map, dt);
    return knock;
  }
  // Steering: wheels turn toward the stick at steerSpeed, with less lock the faster you go.
  const pace = Math.min(1, Math.abs(car.speed) / spec.maxSpeed);
  const lock = spec.maxSteer * (1 - (1 - spec.highSpeedSteer) * pace);
  car.steer = toward(car.steer, -controls.steer * lock, spec.steerSpeed * dt);

  // Pedals: throttle against the motion brakes first, then drives the other way.
  const t = Math.max(-1, Math.min(1, controls.throttle));
  if (controls.handbrake) car.speed = toward(car.speed, 0, spec.brake * HANDBRAKE * dt);
  else if (t > 0) {
    car.speed =
      car.speed < -0.1
        ? toward(car.speed, 0, spec.brake * t * dt)
        : Math.min(spec.maxSpeed, car.speed + spec.accel * t * dt);
  } else if (t < 0) {
    car.speed =
      car.speed > 0.1
        ? toward(car.speed, 0, spec.brake * -t * dt)
        : Math.max(-spec.reverseSpeed, car.speed + spec.accel * t * dt);
  } else car.speed = toward(car.speed, 0, spec.coast * dt);

  // Bicycle model: the car turns about its rear axle at speed · tan(steer) / wheelBase.
  const loose = controls.handbrake && Math.abs(car.speed) > SLIDE_FROM;
  const turn = ((car.speed * Math.tan(car.steer)) / spec.wheelBase) * (loose ? SWING : 1) * dt;
  car.yaw += turn;
  grip(car, turn, (loose ? spec.slideGrip : spec.grip) * dt);
  const sin = Math.sin(car.yaw);
  const cos = Math.cos(car.yaw);
  // Forward is (−sin, −cos), right is (cos, −sin).
  car.x += (-sin * car.speed + cos * car.slide) * dt;
  car.z += (-cos * car.speed - sin * car.slide) * dt;

  const lost = collide(car, map, spec, dt);
  rideGround(car, map, dt);
  return lost;
}

/** A little more than life (m/s²): a jump is long enough to enjoy and short enough to steer again. */
const CAR_GRAVITY = 12;
/** The steepest a car climbs, as rise over run: what it meets any steeper lifts it no faster. */
const STEEPEST = 0.5;

/** Puts the car on the ground under it, or lets it fly where the ground falls away faster than it falls. */
function rideGround(car: VehicleState, map: GameMap, dt: number): void {
  const ground = groundAt(map, car.x, car.z);
  if (ground === 0 && car.y === 0) {
    car.vy = 0;
    return;
  }
  const vy = car.vy - CAR_GRAVITY * dt;
  const y = car.y + vy * dt;
  if (y > ground) {
    car.y = y;
    car.vy = vy;
    return;
  }
  const pace = Math.abs(car.speed) * STEEPEST;
  // Landing from a fall: the springs take it. Already on the ground: as fast as the slope goes.
  car.vy = ground === 0 ? 0 : Math.max(-pace, Math.min(pace, (ground - car.y) / dt));
  car.y = ground;
}

/** The handbrake slows less than the brakes (only the back wheels), so a slide carries on. */
const HANDBRAKE = 0.55;
/** Slower than this (m/s) the handbrake just stops the car. */
const SLIDE_FROM = 4;
/** With the back wheels locked the nose swings round this much faster. */
const SWING = 1.45;

/**
 * The car's nose has turned by `turn` but its weight still wants to go the old way. The tyres can
 * take away `hold` m/s of that sideways speed this step: within it the car simply follows its nose
 * (and keeps its speed); beyond it, it slides.
 */
function grip(car: VehicleState, turn: number, hold: number): void {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const ahead = car.speed * cos - car.slide * sin;
  const side = car.slide * cos + car.speed * sin;
  if (Math.abs(side) <= hold) {
    car.speed = (Math.sign(ahead) || 1) * Math.sqrt(ahead * ahead + side * side);
    car.slide = 0;
    return;
  }
  car.speed = ahead;
  car.slide = side - Math.sign(side) * hold;
}

const near: Aabb[] = [];

/** Pushes the car's footprint out of any box it overlaps, and bounces it off; returns the speed lost to it. */
function collide(car: VehicleState, map: GameMap, spec: VehicleSpec, dt: number): number {
  let lost = 0;
  const hl = spec.length / 2;
  const hw = spec.width / 2;
  // On a slope the nose is higher than the middle, by this much at the steepest.
  const under = car.y + VEHICLE_CLEARANCE + (car.y > 0 || car.vy > 0 ? hl * STEEPEST : 0);
  for (let pass = 0; pass < MAX_PUSHES; pass++) {
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    // Footprint corners' reach on each world axis.
    const ex = Math.abs(fx) * hl + Math.abs(fz) * hw;
    const ez = Math.abs(fz) * hl + Math.abs(fx) * hw;
    const n = colliderGridFor(map).query(car.x - ex, car.z - ez, car.x + ex, car.z + ez, near);
    let pushed = false;
    for (let i = 0; i < n; i++) {
      const b = near[i] as Aabb;
      if (b.maxY <= under || b.minY >= car.y + VEHICLE_ROOF) continue;
      const mtv = separate(car.x, car.z, fx, fz, hl, hw, ex, ez, b);
      if (!mtv) continue;
      car.x += mtv.x;
      car.z += mtv.z;
      // How square-on the car meets the wall: 1 head-on, 0 grazing along it.
      const len = Math.hypot(mtv.x, mtv.z) || 1;
      const impact = -(Math.sign(car.speed) * (fx * mtv.x + fz * mtv.z)) / len;
      // Sliding into the wall: that part of the motion stops there. (Right is (−fz, fx).)
      const aside = ((-fz * mtv.x + fx * mtv.z) / len) * car.slide;
      if (aside < 0) {
        lost = Math.max(lost, -aside);
        car.slide *= 1 - Math.min(1, -aside / Math.abs(car.slide));
      }
      if (impact > HEAD_ON) {
        lost = Math.max(lost, Math.abs(car.speed) * impact);
        car.speed = -car.speed * spec.bounce;
      }
      // A glancing hit scrapes along (the push keeps it outside) and bleeds speed.
      else if (impact > 0) car.speed *= Math.max(0, 1 - impact * SCRAPE * dt);
      pushed = true;
    }
    if (!pushed) return lost;
  }
  return lost;
}

/**
 * Smallest push that separates the car's footprint (an oriented rectangle)
 * from a box's footprint, by the separating-axis test on the four candidate
 * axes (the world's x and z, the car's forward and right). Undefined if they
 * do not overlap.
 */
function separate(
  cx: number,
  cz: number,
  fx: number,
  fz: number,
  hl: number,
  hw: number,
  ex: number,
  ez: number,
  b: Aabb,
): { x: number; z: number } | undefined {
  const bx = (b.minX + b.maxX) / 2;
  const bz = (b.minZ + b.maxZ) / 2;
  const bhx = (b.maxX - b.minX) / 2;
  const bhz = (b.maxZ - b.minZ) / 2;
  const dx = cx - bx;
  const dz = cz - bz;
  let best = Infinity;
  let ax = 0;
  let az = 0;
  // World x and z: the car's extent is (ex, ez).
  const ox = ex + bhx - Math.abs(dx);
  if (ox <= EPS) return undefined;
  if (ox < best) [best, ax, az] = [ox, Math.sign(dx) || 1, 0];
  const oz = ez + bhz - Math.abs(dz);
  if (oz <= EPS) return undefined;
  if (oz < best) [best, ax, az] = [oz, 0, Math.sign(dz) || 1];
  // The car's own axes: the box projects to |axis.x|·bhx + |axis.z|·bhz.
  for (const [ux, uz, half] of [
    [fx, fz, hl],
    [-fz, fx, hw],
  ] as const) {
    const d = dx * ux + dz * uz;
    const o = half + Math.abs(ux) * bhx + Math.abs(uz) * bhz - Math.abs(d);
    if (o <= EPS) return undefined;
    if (o < best) [best, ax, az] = [o, ux * (Math.sign(d) || 1), uz * (Math.sign(d) || 1)];
  }
  return { x: ax * best, z: az * best };
}

/** Distance (m) from (x, z) to the nearest point of a car's footprint; 0 on or inside it. */
export function distanceToCar(car: VehicleState, spec: VehicleSpec, x: number, z: number): number {
  const fx = -Math.sin(car.yaw);
  const fz = -Math.cos(car.yaw);
  const dx = x - car.x;
  const dz = z - car.z;
  // Into the car's frame: along its forward and its right.
  const along = dx * fx + dz * fz;
  const across = dx * -fz + dz * fx;
  const ox = Math.max(0, Math.abs(along) - spec.length / 2);
  const oz = Math.max(0, Math.abs(across) - spec.width / 2);
  return Math.hypot(ox, oz);
}

/** A car as something to bump into: where it stands and how big it is. */
export interface CarFootprint {
  readonly state: VehicleState;
  readonly spec: VehicleSpec;
}

/** Bodies standing this much higher than a car's wheels (an upper floor) are above it. */
export const BODY_ABOVE_CARS = VEHICLE_ROOF;
const BODY_GAP = 1e-4;
const bodyNear: Aabb[] = [];

/**
 * Pushes a body (a circle of `radius` on the ground plane) out of every car
 * footprint it overlaps, after its movement step: cars are solid, but they
 * move, so they cannot live in the static collision map. A push that would
 * shove the body into a wall is skipped (the car scrapes past instead), so a
 * body is never wedged inside the map. Shared by server and client
 * prediction, like stepBody. Returns whether the body moved.
 */
export function pushBodyOutOfCars(
  body: BodyState,
  cfg: MovementSettings,
  cars: Iterable<CarFootprint>,
  map: GameMap,
): boolean {
  const radius = cfg.radius;
  const height = bodyHeight(body, cfg);
  let moved = false;
  for (const { state: car, spec } of cars) {
    const reach = (spec.length + spec.width) / 2 + radius;
    if (Math.abs(car.x - body.x) > reach || Math.abs(car.z - body.z) > reach) continue;
    if (body.y - car.y >= BODY_ABOVE_CARS || car.y - body.y >= height) continue;
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const dx = body.x - car.x;
    const dz = body.z - car.z;
    // Into the car's frame: along its forward and its right (−fz, fx).
    const along = dx * fx + dz * fz;
    const across = dx * -fz + dz * fx;
    const hl = spec.length / 2;
    const hw = spec.width / 2;
    const ca = Math.max(-hl, Math.min(hl, along));
    const cc = Math.max(-hw, Math.min(hw, across));
    let na = along - ca;
    let nc = across - cc;
    const d = Math.hypot(na, nc);
    if (d >= radius) continue;
    let push: number;
    if (d > 1e-9) {
      na /= d;
      nc /= d;
      push = radius - d + BODY_GAP;
    } else {
      // The centre is inside the footprint: leave by the nearest side.
      const outA = hl - Math.abs(along);
      const outC = hw - Math.abs(across);
      if (outA < outC) [na, nc, push] = [Math.sign(along) || 1, 0, outA + radius + BODY_GAP];
      else [na, nc, push] = [0, Math.sign(across) || 1, outC + radius + BODY_GAP];
    }
    // Back to world axes.
    const wx = (na * fx - nc * fz) * push;
    const wz = (na * fz + nc * fx) * push;
    if (blockedByMap(map, body.x + wx, body.y, body.z + wz, radius, height, cfg.stepHeight))
      continue;
    body.x += wx;
    body.z += wz;
    // Lose the speed that was driving into the car.
    const nx = wx / push;
    const nz = wz / push;
    const into = body.vx * nx + body.vz * nz;
    if (into < 0) {
      body.vx -= into * nx;
      body.vz -= into * nz;
    }
    moved = true;
  }
  return moved;
}

function blockedByMap(
  map: GameMap,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  /** Ledges this low (a kerb) do not block: the next movement step climbs them. */
  stepHeight: number,
): boolean {
  const n = colliderGridFor(map).query(x - r, z - r, x + r, z + r, bodyNear);
  for (let i = 0; i < n; i++) {
    const b = bodyNear[i] as Aabb;
    if (
      b.maxY - y > stepHeight &&
      x - r < b.maxX &&
      x + r > b.minX &&
      y < b.maxY &&
      y + h > b.minY &&
      z - r < b.maxZ &&
      z + r > b.minZ
    ) {
      return true;
    }
  }
  return false;
}

/** How far from the car's side a driver steps out, m. */
const EXIT_GAP = 0.8;

/**
 * Where a driver may step out, best first: the driver's door (left), the
 * other door, behind, in front. The server takes the first that is free.
 */
export function exitSpots(car: VehicleState, spec: VehicleSpec): { x: number; z: number }[] {
  const fx = -Math.sin(car.yaw);
  const fz = -Math.cos(car.yaw);
  // The car's right is its forward turned clockwise: (−fz, fx).
  const rx = -fz;
  const rz = fx;
  const side = spec.width / 2 + EXIT_GAP;
  const end = spec.length / 2 + EXIT_GAP;
  return [
    { x: car.x - rx * side, z: car.z - rz * side },
    { x: car.x + rx * side, z: car.z + rz * side },
    { x: car.x - fx * end, z: car.z - fz * end },
    { x: car.x + fx * end, z: car.z + fz * end },
  ];
}

/**
 * Pushes car `a` out of car `b` (both footprints are oriented rectangles) and
 * bounces it, like a wall would; true if they touched. The caller decides
 * which car moves (the one that drove into the other).
 */
export function collideCars(
  a: VehicleState,
  specA: VehicleSpec,
  b: VehicleState,
  specB: VehicleSpec,
): boolean {
  if (Math.abs(a.y - b.y) >= VEHICLE_ROOF) return false; // one flies over the other
  const mtv = separateRects(a, specA, b, specB);
  if (!mtv) return false;
  a.x += mtv.x;
  a.z += mtv.z;
  a.slide *= 0.5;
  const fx = -Math.sin(a.yaw);
  const fz = -Math.cos(a.yaw);
  const len = Math.hypot(mtv.x, mtv.z) || 1;
  const impact = -(Math.sign(a.speed) * (fx * mtv.x + fz * mtv.z)) / len;
  if (impact > HEAD_ON) {
    // Some of the shove goes into the other car, the rest bounces back.
    b.speed += a.speed * 0.3;
    a.speed = -a.speed * specA.bounce;
  } else if (impact > 0) a.speed *= 1 - impact * 0.1;
  return true;
}

/** Separating-axis test between two oriented rectangles; the push that moves `a` out of `b`. */
function separateRects(
  a: VehicleState,
  specA: VehicleSpec,
  b: VehicleState,
  specB: VehicleSpec,
): { x: number; z: number } | undefined {
  const axesOf = (yaw: number) => {
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    return [
      [fx, fz],
      [-fz, fx],
    ] as const;
  };
  const extent = (yaw: number, spec: VehicleSpec, ux: number, uz: number) => {
    const [[fx, fz], [rx, rz]] = axesOf(yaw);
    return (
      Math.abs(fx * ux + fz * uz) * (spec.length / 2) +
      Math.abs(rx * ux + rz * uz) * (spec.width / 2)
    );
  };
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  let best = Infinity;
  let px = 0;
  let pz = 0;
  for (const [ux, uz] of [...axesOf(a.yaw), ...axesOf(b.yaw)]) {
    const d = dx * ux + dz * uz;
    const overlap = extent(a.yaw, specA, ux, uz) + extent(b.yaw, specB, ux, uz) - Math.abs(d);
    if (overlap <= EPS) return undefined;
    if (overlap < best) {
      best = overlap;
      const sign = Math.sign(d) || 1;
      px = ux * sign;
      pz = uz * sign;
    }
  }
  return { x: px * best, z: pz * best };
}

/** Where the eye of somebody in a car is (m): the chase camera circles it, and their shots start there. */
export const CAR_EYE_HEIGHT = 1.7;
/** The part of a car that stops bullets, from the sills to the roof (m). */
export const CAR_HULL = { bottom: 0.2, top: 1.3 } as const;

/**
 * Distance along a unit ray to a car's hull, or undefined when it misses or is further than
 * `maxDist`. Cars are cover, and they can be shot to pieces.
 */
export function rayCar(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  car: CarFootprint,
  maxDist: number,
): number | undefined {
  const { state, spec } = car;
  const fx = -Math.sin(state.yaw);
  const fz = -Math.cos(state.yaw);
  const px = ox - state.x;
  const pz = oz - state.z;
  // Cheap miss: the closest the ray comes to the car's middle is further than its corners.
  const reach = (spec.length + spec.width) / 2;
  if (px * px + pz * pz > (maxDist + reach) * (maxDist + reach)) return undefined;
  hull.minX = -spec.length / 2;
  hull.maxX = spec.length / 2;
  hull.minZ = -spec.width / 2;
  hull.maxZ = spec.width / 2;
  // Into the car's frame: x along its forward, z along its right (−fz, fx).
  return rayAabb(
    px * fx + pz * fz,
    oy - state.y,
    px * -fz + pz * fx,
    dx * fx + dz * fz,
    dy,
    dx * -fz + dz * fx,
    hull,
    maxDist,
  );
}

const hull = { minX: 0, minY: CAR_HULL.bottom, minZ: 0, maxX: 0, maxY: CAR_HULL.top, maxZ: 0 };
