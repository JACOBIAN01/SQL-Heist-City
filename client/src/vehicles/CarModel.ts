import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, Vector3, type Object3D } from 'three';
import {
  groundAt,
  inTheAir,
  type GameMap,
  type VehicleSpec,
  type VehicleState,
} from '@heist/shared';
import { FACES_ENDS, GLASS_STATE, PILLAR, newLook, wear, type CarLook } from './carMaterial';

/** Wheels are parts of their own in a car's file (tools/city/build-real-cars.mjs); their origins are the axles. */
const FRONT = ['wheel_fl', 'wheel_fr'] as const;
const WHEELS = [...FRONT, 'wheels_back'] as const;

/** One kind of car, as it was loaded: what every car of that kind shares. */
export interface CarArt {
  readonly id: string;
  /** Its layer in the textures. */
  readonly layer: number;
  /** `body`, the wheels, and the whole car twice more for further away: `middle` and `far`. */
  readonly parts: ReadonlyMap<string, { readonly geometry: BufferGeometry; readonly at: Object3D }>;
  /** Wheel radius (m), for how fast they spin. */
  readonly radius: number;
  readonly cabin: readonly number[];
  /** The colours it leaves the factory in; none for a car with a livery. */
  readonly paints: readonly number[];
}

/**
 * A copy with fresh attributes, all plain numbers: loaded attributes can differ in internal
 * details (interleaving, GPU type) that stop geometries merging, and WebGPU has no single bytes,
 * which is how the file stores what glows.
 */
export function plain(source: BufferGeometry): BufferGeometry {
  const out = new BufferGeometry();
  for (const [name, attr] of Object.entries(source.attributes)) {
    const a = attr as BufferAttribute;
    const array = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++)
      for (let c = 0; c < a.itemSize; c++) array[i * a.itemSize + c] = a.getComponent(i, c);
    out.setAttribute(name, new BufferAttribute(array, a.itemSize));
  }
  if (source.index) out.setIndex(Array.from(source.index.array as ArrayLike<number>));
  return out;
}

/** How much of the way to the ground's slope a car leans in one frame. */
const SPRING = 0.3;

/** A motorbike leans into a turn at most this far (rad); a car's body rolls out of it at most that. */
const MAX_LEAN = 0.65;
const MAX_ROLL = 0.045;

/** How far a car is tipped to the side (rad, positive to its left) by the turn it is in. */
export function rollOf(
  state: Pick<VehicleState, 'speed' | 'steer' | 'slide'>,
  spec: Pick<VehicleSpec, 'wheelBase' | 'throwsRiderAt'>,
): number {
  // Sideways pull of the turn, in g; positive in a left turn.
  const pull = (state.speed * Math.abs(state.speed) * Math.tan(state.steer)) / spec.wheelBase / 9.8;
  if (spec.throwsRiderAt > 0) return Math.max(-MAX_LEAN, Math.min(MAX_LEAN, Math.atan(pull * 0.5)));
  return -Math.max(-MAX_ROLL, Math.min(MAX_ROLL, pull * 0.02));
}

/** How a car leans: its nose up (rad), and to the side (positive to its left). */
export interface Lean {
  readonly pitch: number;
  readonly roll: number;
}
const LEVEL: Lean = { pitch: 0, roll: 0 };

/** The lean of the ground under a car, or of its flight; level on the flat, where nearly all are. */
export function leanOf(
  state: Pick<VehicleState, 'x' | 'y' | 'z' | 'yaw' | 'speed' | 'vy'>,
  spec: Pick<VehicleSpec, 'wheelBase' | 'width'>,
  map: GameMap | undefined,
): Lean {
  if (!map?.ground) return LEVEL;
  if (inTheAir(state as VehicleState, map))
    return { pitch: Math.atan2(state.vy, Math.max(4, Math.abs(state.speed))), roll: 0 };
  const fx = -Math.sin(state.yaw);
  const fz = -Math.cos(state.yaw);
  const along = spec.wheelBase / 2;
  const across = spec.width / 2;
  const at = (a: number, b: number) =>
    groundAt(map, state.x + fx * a - fz * b, state.z + fz * a + fx * b);
  return {
    pitch: Math.atan2(at(along, 0) - at(-along, 0), 2 * along),
    roll: Math.atan2(at(0, across) - at(0, -across), 2 * across),
  };
}

/** One merged geometry per kind of car (body and wheels together), shared by every parked copy. */
const stillGeometry = new WeakMap<CarArt, BufferGeometry>();

function mergedGeometry(art: CarArt): BufferGeometry {
  let merged = stillGeometry.get(art);
  if (merged) return merged;
  const whole = ['body', ...WHEELS].flatMap((name) => {
    const part = art.parts.get(name);
    const p = part?.at.position;
    return part && p ? [part.geometry.clone().translate(p.x, p.y, p.z)] : [];
  });
  merged = mergeGeometries(whole) ?? new BufferGeometry();
  stillGeometry.set(art, merged);
  return merged;
}

/** Something that comes off a car, turned about its own middle; `at`: where that is on the car. */
export interface LoosePart {
  readonly geometry: BufferGeometry;
  readonly at: Vector3;
  readonly wheel: boolean;
}

const bonnets = new WeakMap<CarArt, LoosePart | undefined>();

function bonnetOf(art: CarArt): LoosePart | undefined {
  if (!bonnets.has(art)) bonnets.set(art, cutBonnet(art));
  return bonnets.get(art);
}

/**
 * The bonnet as a sheet of its own, seen from both sides: what faces up ahead of the windscreen.
 * Why cut out here: a car only loses it when it blows up, so no download carries it twice.
 */
function cutBonnet(art: CarArt): LoosePart | undefined {
  const from = art.parts.get('body')?.geometry;
  const [belt = 0, , front = 0] = art.cabin;
  if (!from?.index || belt === 0) return undefined;
  const { position, normal } = from.attributes;
  if (!position || !normal) return undefined;
  const corners: number[] = [];
  for (let i = 0; i < from.index.count; i += 3) {
    const t = [0, 1, 2].map((k) => from.index?.getX(i + k) ?? 0);
    const up = t.every((v) => normal.getY(v) > 0.6 && position.getY(v) > belt * 0.6);
    if (up && t.every((v) => position.getZ(v) < front && Math.abs(position.getX(v)) < 0.7))
      corners.push(...t);
  }
  if (corners.length === 0) return undefined;
  const geometry = new BufferGeometry();
  for (const [name, a] of Object.entries(from.attributes)) geometry.setAttribute(name, a.clone());
  const under = corners.flatMap((v, i) =>
    i % 3 === 0 ? [v, corners[i + 2] ?? v, corners[i + 1] ?? v] : [],
  );
  geometry.setIndex([...corners, ...under]);
  const packed = geometry.toNonIndexed();
  geometry.dispose();
  packed.computeBoundingBox();
  const at = packed.boundingBox?.getCenter(new Vector3()) ?? new Vector3();
  packed.translate(-at.x, -at.y, -at.z);
  return { geometry: packed, at, wheel: false };
}

/** The windows of a car, seen by its driver. */
export const WINDOWS = [
  'front',
  'back',
  'leftFront',
  'leftBack',
  'rightFront',
  'rightBack',
] as const;
export type CarWindow = (typeof WINDOWS)[number];
export type GlassState = keyof typeof GLASS_STATE;

/** Which window is at this place on a car (m, in its own directions), if any: as its shader sees it. */
export function windowAt(
  { x: belt, y: roof, z: front }: CarLook['cabin'],
  at: { readonly x: number; readonly y: number; readonly z: number },
  normal: { readonly y: number; readonly z: number },
): CarWindow | undefined {
  if (belt === 0 || at.y < belt + 0.02 || at.y > roof - 0.03 || normal.y > 0.93) return undefined;
  if (normal.z < -FACES_ENDS) return 'front';
  if (normal.z > FACES_ENDS) return 'back';
  const back = at.z > front + PILLAR;
  if (at.x < 0) return back ? 'leftBack' : 'leftFront';
  return back ? 'rightBack' : 'rightFront';
}

/** From this far away (m) a car is drawn simpler, and from that far simpler still. */
const MIDDLE_FROM = 32;
const FAR_FROM = 95;
/** A car changes back this much (m) nearer, so that it does not flicker between two of them. */
const SLACK = 3;

/** The lights on a police car's roof: only one side is lit at a time. */
export const ROOF = { left: -1, right: -4 } as const;

/** How far a wreck that lost its front wheels tips forward (rad). */
const NOSE_DOWN = -0.07;

/** What a car shows of the state it is in. */
export interface CarState {
  /** 0 off … 1 on. */
  readonly lamps: number;
  readonly brakes: number;
  /** 0 as new … 1 about to blow up. */
  readonly damage: number;
  readonly burnt: boolean;
  /** 0 nobody, 1 a driver, 2 somebody next to them as well. */
  readonly people: number;
  /** The light on the roof, 0 … 1, or one of {@link ROOF}. */
  readonly roof: number;
}

/**
 * A drawn car: placed from a VehicleState, front wheels turned by the steering, all wheels rolling
 * with the speed. Close by, a car standing still is drawn as one merged mesh (one draw call instead
 * of four), so a street of parked cars stays cheap; it switches to the jointed version as soon as it
 * moves. Further away it is one simpler mesh either way: nobody sees those wheels turn.
 */
export class CarModel {
  readonly object = new Group();
  private readonly wheels: Object3D[] = [];
  private readonly front: Object3D[] = [];
  private readonly jointed = new Group();
  private readonly still: Mesh;
  private readonly middle: Mesh;
  private readonly far: Mesh;
  readonly look: CarLook;
  private readonly factory: Color;
  private pitch = 0;
  private tilt = 0;
  private moving = false;
  private wrecked = false;
  private detail = 0;

  constructor(
    private readonly art: CarArt,
    readonly material: MeshStandardNodeMaterial,
    /** Tells cars of a kind apart: their colour, and where their dents are. */
    id = 0,
  ) {
    this.look = newLook(art.layer, id, art.cabin);
    this.factory = new Color(art.paints[(id * 7) % Math.max(1, art.paints.length)] ?? 0xffffff);
    this.look.paint.copy(this.factory);
    const mesh = (name: string, geometry: BufferGeometry | undefined) => {
      const m = new Mesh(geometry ?? new BufferGeometry(), material);
      m.name = `${art.id}_${name}`;
      m.castShadow = true;
      m.receiveShadow = true;
      wear(m, this.look);
      return m;
    };
    this.jointed.add(mesh('body', art.parts.get('body')?.geometry));
    for (const name of WHEELS) {
      const part = art.parts.get(name);
      if (!part) continue;
      const wheel = mesh(name, part.geometry);
      wheel.position.copy(part.at.position);
      // Steer about y first, then roll about the wheel's own axle (x).
      wheel.rotation.order = 'YXZ';
      this.jointed.add(wheel);
      this.wheels.push(wheel);
      if ((FRONT as readonly string[]).includes(name)) this.front.push(wheel);
    }
    this.still = mesh('still', mergedGeometry(art));
    this.middle = mesh('middle', art.parts.get('middle')?.geometry);
    this.far = mesh('far', art.parts.get('far')?.geometry);
    this.object.add(this.jointed, this.still, this.middle, this.far);
    this.object.name = `car-${art.id}`;
    this.show();
  }

  /** What comes off when it blows up: its front wheels and its bonnet. */
  get loose(): readonly LoosePart[] {
    const parts = FRONT.flatMap((name) => {
      const part = this.art.parts.get(name);
      return part ? [{ geometry: part.geometry, at: part.at.position, wheel: true }] : [];
    });
    const bonnet = bonnetOf(this.art);
    return bonnet ? [...parts, bonnet] : parts;
  }

  get id(): string {
    return this.art.id;
  }

  /** Paints the car; undefined gives back its factory colour. A taxi or a police car stays what it is. */
  setPaint(colour: number | undefined): void {
    if (colour === undefined) this.look.paint.copy(this.factory);
    else this.look.paint.setHex(colour);
  }

  /** Its outside at its finest, for what strikes it. */
  get shape(): BufferGeometry {
    return this.still.geometry;
  }

  private readonly glass = new Map<CarWindow, GlassState>();

  glassOf(window: CarWindow): GlassState {
    return this.glass.get(window) ?? 'whole';
  }

  setGlass(window: CarWindow, state: GlassState): void {
    this.glass.set(window, state);
    const is = (w: CarWindow) => GLASS_STATE[this.glassOf(w)];
    this.look.glass.set(
      is('front'),
      is('back'),
      is('leftFront') + 3 * is('leftBack'),
      is('rightFront') + 3 * is('rightBack'),
    );
  }

  /** Lamps, dents, who sits in it. */
  setState(s: CarState): void {
    const { state, more } = this.look;
    // Repaired, or another car by the same number: it has all its windows again.
    if (s.damage === 0 && state.w > 0)
      for (const w of [...this.glass.keys()]) this.setGlass(w, 'whole');
    state.set(state.x, s.lamps, s.brakes, s.damage);
    more.set(more.x, s.roof, s.people, s.burnt ? 1 : 0);
    if (s.burnt === this.wrecked) return;
    this.wrecked = s.burnt;
    if (s.burnt) for (const w of WINDOWS) this.setGlass(w, 'gone');
    for (const wheel of this.front) wheel.visible = !s.burnt;
    this.show();
  }

  /** How far away it is looked at from (m). */
  seenFrom(distance: number): void {
    const at = this.detail;
    const slack = (level: number) => (at > level ? SLACK : 0);
    const detail = distance > FAR_FROM - slack(1) ? 2 : distance > MIDDLE_FROM - slack(0) ? 1 : 0;
    if (detail === at) return;
    this.detail = detail;
    this.show();
  }

  /** Places the car and its wheels; `distance` is how far it moved since the last pose (m, signed). */
  pose(
    state: Pick<VehicleState, 'x' | 'y' | 'z' | 'yaw' | 'steer'>,
    distance: number,
    moving = distance !== 0,
    roll = 0,
    lean: Lean = LEVEL,
  ): void {
    // The springs: it takes a few frames to follow the ground (or to level out after a landing).
    this.pitch += (lean.pitch - this.pitch) * SPRING;
    this.tilt += (lean.roll - this.tilt) * SPRING;
    this.object.position.set(state.x, state.y, state.z);
    this.object.rotation.set(this.pitch, state.yaw, roll + this.tilt, 'YXZ');
    if (moving !== this.moving) {
      this.moving = moving;
      this.show();
    }
    if (!moving) return;
    for (const w of this.front) w.rotation.y = state.steer;
    // Rolling forward (−z) turns the wheel's top toward −z: negative about x.
    for (const w of this.wheels) w.rotation.x -= distance / this.art.radius;
  }

  private show(): void {
    const inParts = this.moving || this.wrecked;
    this.jointed.visible = this.detail === 0 && inParts;
    this.still.visible = this.detail === 0 && !inParts;
    // Without its front wheels it lies on its nose.
    this.jointed.rotation.x = this.wrecked ? NOSE_DOWN : 0;
    this.jointed.position.y = this.wrecked ? -this.art.radius * 0.35 : 0;
    this.middle.visible = this.detail === 1;
    this.far.visible = this.detail === 2;
  }

  /** True while the car is on the move. For tests. */
  get isMoving(): boolean {
    return this.moving;
  }

  /** For tests. */
  get wheelCount(): number {
    return this.wheels.length;
  }
}
