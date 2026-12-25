import { Vector3 } from 'three';
import type { Blow } from './Blows';

/** What a falling body runs into. */
export interface RagdollWorld {
  /** Called before each update with the middle of the body: time to look up what is near. */
  gather?(around: Vector3): void;
  /** The height of the ground under a point (m). */
  floorAt(x: number, y: number, z: number): number;
  /** Moves a ball of radius `r` at `p` out of walls, cars and furniture. */
  pushOut?(p: Vector3, r: number): void;
}

/** The points a body is made of, and how thick it is there (m). */
export const POINTS = {
  pelvis: 0.13,
  hipL: 0.09,
  hipR: 0.09,
  chest: 0.14,
  shoulderL: 0.08,
  shoulderR: 0.08,
  head: 0.11,
  elbowL: 0.05,
  elbowR: 0.05,
  handL: 0.05,
  handR: 0.05,
  kneeL: 0.065,
  kneeR: 0.065,
  footL: 0.06,
  footR: 0.06,
} as const;
export type PointName = keyof typeof POINTS;
export const POINT_NAMES = Object.keys(POINTS) as PointName[];

/** How heavy each point is, for how much a pull moves it. */
const MASS: Readonly<Record<PointName, number>> = {
  pelvis: 12,
  hipL: 5,
  hipR: 5,
  chest: 16,
  shoulderL: 5,
  shoulderR: 5,
  head: 5,
  elbowL: 2,
  elbowR: 2,
  handL: 1.2,
  handR: 1.2,
  kneeL: 5,
  kneeR: 5,
  footL: 2,
  footR: 2,
};

/** Held at the length they have at the start: bones, and braces that keep the trunk in shape. */
const STICKS: readonly (readonly [PointName, PointName])[] = [
  ['pelvis', 'hipL'],
  ['pelvis', 'hipR'],
  ['hipL', 'hipR'],
  ['chest', 'shoulderL'],
  ['chest', 'shoulderR'],
  ['shoulderL', 'shoulderR'],
  ['chest', 'head'],
  ['shoulderL', 'elbowL'],
  ['elbowL', 'handL'],
  ['shoulderR', 'elbowR'],
  ['elbowR', 'handR'],
  ['hipL', 'kneeL'],
  ['kneeL', 'footL'],
  ['hipR', 'kneeR'],
  ['kneeR', 'footR'],
];

/** May bend, but only so far: a share of the length they have when the body stands straight. */
const LIMITS: readonly (readonly [PointName, PointName, least: number, most: number])[] = [
  ['pelvis', 'chest', 0.86, 1.02],
  ['hipL', 'shoulderL', 0.78, 1.06],
  ['hipR', 'shoulderR', 0.78, 1.06],
  ['hipL', 'shoulderR', 0.84, 1.06],
  ['hipR', 'shoulderL', 0.84, 1.06],
  ['head', 'shoulderL', 0.8, 1.15],
  ['head', 'shoulderR', 0.8, 1.15],
  ['pelvis', 'head', 0.82, 1.02],
];
/** Arms and legs fold until the ends are this share of their full length apart. */
const FOLDED = { arm: 0.38, leg: 0.42 } as const;

const GRAVITY = 9.8;
const STEP = 1 / 120;
/** Never more of these at once (a stall must not explode the body). */
const MAX_STEPS = 8;
const ROUNDS = 10;
/** Speed lost to the air and to soft tissue (1/s), and to the ground (1/s) while touching it. */
const DAMPING = 0.35;
const GRIP = 9;
/** Slower than this (m/s) for this long (s) and it is at rest. */
const STILL = 0.05;
const REST_AFTER = 0.5;
const LONGEST = 6;

interface Point {
  readonly at: Vector3;
  readonly was: Vector3;
  readonly radius: number;
  readonly inverseMass: number;
}
interface Rod {
  readonly a: Point;
  readonly b: Point;
  readonly least: number;
  readonly most: number;
}

const gap = new Vector3();
const side = new Vector3();
const front = new Vector3();
const up = new Vector3();
const knee = new Vector3();

/**
 * A body with nobody in it (61.3): fifteen weights joined by bones that keep their length, falling
 * and folding over whatever is there. Knees and elbows only bend the way they do in life.
 * Pattern: Verlet integration (positions only, no speeds or turns) — Why: joints are solved by
 * moving points back together, which cannot blow up and costs a few microseconds.
 */
export class Ragdoll {
  readonly points = {} as Record<PointName, Point>;
  private readonly all: Point[] = [];
  private readonly rods: Rod[] = [];
  private carry = 0;
  private still = 0;
  private age = 0;

  /**
   * `pose` is where the joints are now; `straight` the length of a leg and an arm; `velocity` how
   * fast the whole body moves (m/s), and `blow` an extra push to one point of it.
   */
  constructor(
    pose: Readonly<Record<PointName, Vector3>>,
    private readonly world: RagdollWorld,
    velocity: Vector3,
    blow?: Blow,
  ) {
    for (const name of POINT_NAMES) {
      const at = pose[name].clone();
      const point = { at, was: at.clone(), radius: POINTS[name], inverseMass: 1 / MASS[name] };
      this.points[name] = point;
      this.all.push(point);
      this.push(point, velocity);
    }
    const p = this.points;
    const length = (a: PointName, b: PointName) => pose[a].distanceTo(pose[b]);
    const rod = (a: PointName, b: PointName, least: number, most: number) =>
      this.rods.push({ a: p[a], b: p[b], least, most });
    for (const [a, b] of STICKS) rod(a, b, length(a, b), length(a, b));
    for (const [a, b, least, most] of LIMITS) rod(a, b, length(a, b) * least, length(a, b) * most);
    for (const s of ['L', 'R'] as const) {
      const arm = length(`shoulder${s}`, `elbow${s}`) + length(`elbow${s}`, `hand${s}`);
      const leg = length(`hip${s}`, `knee${s}`) + length(`knee${s}`, `foot${s}`);
      rod(`shoulder${s}`, `hand${s}`, arm * FOLDED.arm, arm * 0.995);
      rod(`hip${s}`, `foot${s}`, leg * FOLDED.leg, leg * 0.995);
    }
    // Legs do not pass through each other.
    rod('kneeL', 'kneeR', 0.14, Infinity);
    rod('footL', 'footR', 0.13, Infinity);
    if (blow) {
      this.push(p[blow.to], blow.velocity);
      // A hit turns the trunk with it, so that nobody falls like a plank.
      this.push(p.chest, gap.copy(blow.velocity).multiplyScalar(0.35));
    }
  }

  private push(p: Point, velocity: Vector3): void {
    p.was.addScaledVector(velocity, -STEP);
  }

  /** Nothing moves any more: no need to work it out again. */
  get atRest(): boolean {
    return this.still >= REST_AFTER || this.age > LONGEST;
  }

  update(dtSeconds: number): void {
    if (this.atRest) return;
    this.world.gather?.(this.points.pelvis.at);
    this.carry = Math.min(this.carry + dtSeconds, STEP * MAX_STEPS);
    while (this.carry >= STEP) {
      this.carry -= STEP;
      this.age += STEP;
      this.step();
    }
  }

  private step(): void {
    const keep = Math.exp(-DAMPING * STEP);
    let fastest = 0;
    for (const p of this.all) {
      gap.subVectors(p.at, p.was).multiplyScalar(keep);
      fastest = Math.max(fastest, gap.length() / STEP);
      p.was.copy(p.at);
      p.at.add(gap);
      p.at.y -= GRAVITY * STEP * STEP;
    }
    this.still = fastest < STILL + GRAVITY * STEP ? this.still + STEP : 0;
    for (let k = 0; k < ROUNDS; k++) {
      for (const r of this.rods) this.solve(r);
      this.bendRight('L');
      this.bendRight('R');
      for (const p of this.all) this.touch(p, k === ROUNDS - 1);
    }
  }

  private solve({ a, b, least, most }: Rod): void {
    gap.subVectors(b.at, a.at);
    const now = gap.length();
    const want = now < least ? least : now > most ? most : now;
    if (want === now || now < 1e-6) return;
    const share = (now - want) / now / (a.inverseMass + b.inverseMass);
    a.at.addScaledVector(gap, share * a.inverseMass);
    b.at.addScaledVector(gap, -share * b.inverseMass);
  }

  /** A knee stays in front of the line from hip to foot, an elbow behind the one from shoulder to hand. */
  private bendRight(s: 'L' | 'R'): void {
    const p = this.points;
    side.subVectors(p.hipR.at, p.hipL.at);
    up.subVectors(p.chest.at, p.pelvis.at);
    front.crossVectors(up, side).normalize();
    this.keepAhead(p[`hip${s}`], p[`knee${s}`], p[`foot${s}`], front);
    side.subVectors(p.shoulderR.at, p.shoulderL.at);
    front.crossVectors(up, side).normalize().negate();
    this.keepAhead(p[`shoulder${s}`], p[`elbow${s}`], p[`hand${s}`], front);
  }

  private keepAhead(from: Point, joint: Point, to: Point, way: Vector3): void {
    gap.subVectors(to.at, from.at);
    const square = gap.lengthSq();
    if (square < 1e-6) return;
    knee.subVectors(joint.at, from.at);
    knee.addScaledVector(gap, -knee.dot(gap) / square);
    // How far the joint is out of line the wrong way; along the limb itself nothing is wrong.
    const wrong = -knee.dot(way);
    if (wrong <= 0) return;
    joint.at.addScaledVector(way, wrong * 0.6);
    from.at.addScaledVector(way, -wrong * 0.1);
    to.at.addScaledVector(way, -wrong * 0.3);
  }

  private touch(p: Point, last: boolean): void {
    const floor = this.world.floorAt(p.at.x, p.at.y, p.at.z) + p.radius;
    const down = p.at.y < floor;
    if (down) p.at.y = floor;
    this.world.pushOut?.(p.at, p.radius);
    if (!down || !last) return;
    // It grips where it lies and does not bounce.
    const slip = 1 - Math.exp(-GRIP * STEP);
    p.was.x += (p.at.x - p.was.x) * slip;
    p.was.z += (p.at.z - p.was.z) * slip;
    p.was.y = Math.max(p.was.y, p.at.y - 0.001);
  }
}
