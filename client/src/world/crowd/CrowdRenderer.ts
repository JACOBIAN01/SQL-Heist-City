import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  type BufferGeometry,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtmosphereSettings } from '@heist/shared';
import type { BakedPedestrian } from './bakePedestrian';
import type { CrowdModel, PedPose } from './CrowdModel';
import { HeldThings } from './HeldThings';
import { paceOf, type Move } from './moves';
import { PedestrianMesh, type Figure, type Stand } from './PedestrianMesh';

/** Going down is quicker than the clip (which was made for something slower); getting up is it backwards. */
const FALL_RATE = 2.2;
const RISE_SECONDS = 0.9;
const RISE_RATE = 2.4 / RISE_SECONDS;
/** Further than this (m) nobody can see into a car. */
const DRIVER_SEEN = 45;
const DRIVER_SHIRTS = [0x34495e, 0x7f8c8d, 0xc0392b, 0x2980b9, 0xecf0f1, 0x27ae60];
/** Drivers are told from people on foot by this. */
const DRIVER_IDS = 1_000_000;
/** Closer than this (m) somebody has all their folds and features; a little further before they lose them. */
const SHARP = { from: 16, to: 19 } as const;
/** Whose eyes the crowd is drawn for. */
export interface Viewer {
  readonly x: number;
  readonly z: number;
  /** Which way they look, if known: a level direction of length 1. */
  readonly ahead?: { readonly x: number; readonly z: number };
}

/** This near (m) somebody is drawn all round, for the shadow they throw into the picture. */
const ALL_ROUND = 22;
/** Beyond it only those within about 65° of straight ahead: a wide lens sees 50°. */
const IN_SIGHT = 0.42;

/** Behind the viewer. Why: that is two thirds of a crowd, which buys twice as many people in front. */
function outOfSight(p: { readonly x: number; readonly z: number }, { x, z, ahead }: Viewer) {
  if (!ahead) return false;
  const [dx, dz] = [p.x - x, p.z - z];
  const far = Math.hypot(dx, dz);
  return far > ALL_ROUND && dx * ahead.x + dz * ahead.z < far * IN_SIGHT;
}

/** Beyond this (m) somebody may swap a stand-in's body for their own. */
const CHANGE_AT = 30;
/** How long (s) one move takes to melt into the next, and how fast a body turns (1/s). */
const MELT = 0.32;
const TURN_RATE = 9;
/** Somebody not drawn for this long (s) is forgotten. */
const FORGET = 4;

/** A person as three boxes (legs, torso, head), about 1.7 m tall: before the bodies have loaded. */
function boxPerson(): BufferGeometry {
  const part = (w: number, h: number, d: number, y: number) =>
    new BoxGeometry(w, h, d).translate(0, y, 0);
  return mergeGeometries(
    [part(0.3, 0.8, 0.2, 0.4), part(0.46, 0.65, 0.26, 1.12), part(0.22, 0.24, 0.22, 1.58)],
    false,
  ) as BufferGeometry;
}

/** Somebody at the wheel of a car that goes by. */
export interface SeatedDriver {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  /** The car's yaw: 0 faces −z. */
  readonly yaw: number;
  /** An officer in a patrol car. */
  readonly officer?: boolean;
}

/** One build of person, close by and further off. */
class Build {
  readonly sharp: PedestrianMesh;
  readonly light: PedestrianMesh;

  constructor(
    scene: Scene,
    readonly baked: BakedPedestrian,
    capacity: number,
  ) {
    this.sharp = new PedestrianMesh(scene, baked, baked.near, true, capacity);
    this.light = new PedestrianMesh(scene, baked, baked.far, false, capacity);
  }

  each(what: (mesh: PedestrianMesh) => void): void {
    what(this.sharp);
    what(this.light);
  }
}

/** What is remembered of somebody from one frame to the next, so that nothing about them jumps. */
interface Seen {
  build: Build;
  move: Move;
  time: number;
  timeBefore: number;
  was: Move;
  wasTime: number;
  /** Seconds left of melting from one into the other. */
  melt: number;
  readonly at: Stand;
  readonly before: Stand;
  sharp: boolean;
  /** When they were last drawn. */
  last: number;
  shirt: number;
  seed: number;
  left: number;
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/**
 * Draws the crowd (Phases 29.1, 43.1 and 61.1): recorded people, one draw call per build and level
 * of detail; box figures until the first build has loaded. Only those within the draw radius are
 * placed each frame.
 */
export class CrowdRenderer {
  private readonly boxes: InstancedMesh;
  private readonly builds: Build[] = [];
  /** How many builds there will be: people keep their looks while the rest are still on their way. */
  private expected = 1;
  private officer: Build | undefined;
  private readonly seen = new Map<number, Seen>();
  private readonly held: HeldThings;
  private readonly dummy = new Object3D();
  private readonly colour = new Color();
  private time = 0;
  /** What was drawn last frame (for tests and the debug overlay). */
  drawn = { near: 0, far: 0 };

  constructor(
    private readonly scene: Scene,
    private readonly model: CrowdModel,
    private readonly settings: () => AtmosphereSettings['crowd'],
    private readonly capacity = 500,
  ) {
    this.boxes = new InstancedMesh(
      boxPerson(),
      new MeshStandardMaterial({ roughness: 0.9 }),
      capacity,
    );
    this.boxes.instanceMatrix.setUsage(DynamicDrawUsage);
    this.boxes.frustumCulled = false; // instances move all over the city
    this.boxes.count = 0;
    scene.add(this.boxes);
    this.held = new HeldThings(scene);
  }

  /** How many different bodies there will be in the end. */
  expect(builds: number): void {
    this.expected = Math.max(1, builds);
  }

  /** One more body arrived: whoever it is for wears it the next time they come into view. */
  addBody(baked: BakedPedestrian): void {
    this.builds.push(new Build(this.scene, baked, this.capacity));
    this.expected = Math.max(this.expected, this.builds.length);
  }

  /** Who sits in patrol cars from now on; before, it is anybody. */
  setOfficer(baked: BakedPedestrian): void {
    this.officer?.each((m) => m.dispose());
    this.officer = new Build(this.scene, baked, 40);
  }

  /** Places everyone in range. Call once a frame, after the model moved on. */
  update(viewer: Viewer, dtSeconds: number, drivers: Iterable<SeatedDriver> = []): void {
    const { drawRadius } = this.settings();
    this.time += dtSeconds;
    let near = 0;
    let far = 0;
    const begin = (m: PedestrianMesh) => m.begin();
    const end = (m: PedestrianMesh) => m.end();
    for (const b of this.builds) b.each(begin);
    this.officer?.each(begin);
    this.held.begin();
    for (const p of this.model.near(viewer, drawRadius)) {
      if (outOfSight(p, viewer)) continue;
      if (this.builds.length > 0) {
        this.walkOn(p, viewer, dtSeconds);
        near++;
      } else if (far < this.boxes.instanceMatrix.count) this.placeBox(far++, p);
    }
    if (this.builds.length > 0 || this.officer)
      for (const d of drivers) this.drive(d, viewer, dtSeconds);
    for (const b of this.builds) b.each(end);
    this.officer?.each(end);
    this.held.end();
    for (const [id, s] of this.seen) if (this.time - s.last > FORGET) this.seen.delete(id);
    this.boxes.count = far;
    this.boxes.instanceMatrix.needsUpdate = true;
    if (this.boxes.instanceColor) this.boxes.instanceColor.needsUpdate = true;
    this.drawn = { near, far };
  }

  /** The body somebody has; a stand-in while theirs is still loading. */
  private buildFor(id: number): Build {
    // Scattered, so that neighbours in the list are not neighbours in looks.
    const wanted = (id * 7 + (id >> 4)) % this.expected;
    return (this.builds[wanted] ?? this.builds[wanted % this.builds.length]) as Build;
  }

  private walkOn(p: PedPose, viewer: Viewer, dt: number): void {
    const s = this.recall(p.id, () => this.buildFor(p.id), p, p.move, p.phase);
    // Their own body has come since: far enough off nobody sees them change.
    if (!s.sharp && Math.hypot(p.x - viewer.x, p.z - viewer.z) > CHANGE_AT)
      s.build = this.buildFor(p.id);
    s.shirt = p.tint;
    if (p.act === 'down') {
      const rising = p.downLeft < RISE_SECONDS;
      this.turnTo(s, p.move, dt);
      s.time = rising ? p.downLeft * RISE_RATE : p.downSince * FALL_RATE;
    } else {
      this.turnTo(s, p.move, dt);
      const pace = paceOf(p.move);
      s.time += pace > 0 ? (dt * p.speed) / pace : dt;
    }
    // Whoever was thrown lies the way they fell; everybody else turns as people do.
    const turn = wrap(p.heading - s.at.heading);
    this.place(s, p.x, p.y, p.z, s.at.heading + turn * (1 - Math.exp(-TURN_RATE * dt)));
    this.show(s, viewer);
  }

  private drive(d: SeatedDriver, viewer: Viewer, dt: number): void {
    if (Math.hypot(d.x - viewer.x, d.z - viewer.z) > DRIVER_SEEN || outOfSight(d, viewer)) return;
    const wanted = d.officer ? this.officer : undefined;
    if (!wanted && this.builds.length === 0) return;
    const at = { x: d.x, y: 0.05, z: d.z, heading: d.yaw + Math.PI };
    const s = this.recall(DRIVER_IDS + d.id, () => wanted ?? this.buildFor(d.id), at, 'sit', 0);
    if (wanted) s.build = wanted;
    s.shirt = DRIVER_SHIRTS[d.id % DRIVER_SHIRTS.length] as number;
    this.turnTo(s, 'sit', dt);
    this.place(s, at.x, at.y, at.z, at.heading);
    this.show(s, viewer);
  }

  /** Somebody as they were last drawn, or as they are if that was too long ago. */
  private recall(
    id: number,
    build: () => Build,
    at: Readonly<Stand>,
    move: Move,
    time: number,
  ): Seen {
    const known = this.seen.get(id);
    const last = this.time;
    // Out of sight for a moment, or somewhere else at once: nothing to go on from.
    if (known && Math.hypot(known.at.x - at.x, known.at.z - at.z) < 4) {
      known.last = last;
      return known;
    }
    const here = { x: at.x, y: at.y, z: at.z, heading: at.heading };
    const fresh: Seen = {
      build: build(),
      move,
      time,
      timeBefore: time,
      was: move,
      wasTime: time,
      melt: 0,
      at: here,
      before: { ...here },
      sharp: false,
      last,
      shirt: 0,
      seed: id % DRIVER_IDS,
      left: 0,
    };
    this.seen.set(id, fresh);
    return fresh;
  }

  /** Doing something else from now on: what they did melts away. */
  private turnTo(s: Seen, move: Move, dt: number): void {
    s.timeBefore = s.time;
    if (move !== s.move) {
      s.was = s.move;
      s.wasTime = s.time;
      s.move = move;
      s.melt = MELT;
      // From one gait into another the feet stay where they are in their step.
      if (paceOf(move) === 0 || paceOf(s.was) === 0) s.time = s.timeBefore = 0;
    }
    s.melt = Math.max(0, s.melt - dt);
    s.wasTime += dt;
    const left = s.melt / MELT;
    s.left = left * left * (3 - 2 * left);
  }

  private place(s: Seen, x: number, y: number, z: number, heading: number): void {
    Object.assign(s.before, s.at);
    s.at.x = x;
    s.at.y = y;
    s.at.z = z;
    s.at.heading = heading;
  }

  private show(s: Seen, viewer: Viewer): void {
    const away = Math.hypot(s.at.x - viewer.x, s.at.z - viewer.z);
    s.sharp = away < (s.sharp ? SHARP.to : SHARP.from);
    const mesh = s.sharp ? s.build.sharp : s.build.light;
    mesh.add(s satisfies Figure);
    if (s.sharp) this.held.add(s, s.build.baked);
  }

  private placeBox(slot: number, p: PedPose): void {
    // Steps bounce a little; running people bounce faster and lean into it.
    const bob = p.moving
      ? Math.abs(Math.sin(this.time * (p.fleeing ? 11 : 6) + p.phase)) * 0.05
      : 0;
    const down = p.act === 'down';
    this.dummy.position.set(p.x, p.y + bob, p.z);
    this.dummy.rotation.set(down ? -1.4 : p.fleeing ? 0.18 : 0, p.heading, 0, 'YXZ');
    this.dummy.updateMatrix();
    this.boxes.setMatrixAt(slot, this.dummy.matrix);
    this.boxes.setColorAt(slot, this.colour.setHex(p.tint));
  }

  dispose(): void {
    for (const b of this.builds) b.each((m) => m.dispose());
    this.officer?.each((m) => m.dispose());
    this.held.dispose();
    this.boxes.removeFromParent();
    this.boxes.geometry.dispose();
    (this.boxes.material as MeshStandardMaterial).dispose();
  }
}
