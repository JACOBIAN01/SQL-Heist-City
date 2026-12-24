import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BufferAttribute, BufferGeometry, Group, Mesh, type Object3D } from 'three';
import {
  groundAt,
  inTheAir,
  type GameMap,
  type VehicleSpec,
  type VehicleState,
} from '@heist/shared';
import { createBakedColourMaterial, type NightGlow } from '../render/bakedColourMaterial';

/** Wheel nodes in the car file are `<car>_<part>` (tools/city/build-cars.mjs); their origins are the axles. */
const FRONT = ['wheel_fl', 'wheel_fr'] as const;
const WHEELS = [...FRONT, 'wheels_back'] as const;

/** The windows' colour in the car file. */
const GLASS = 0.028;

/** One material for every car (see createBakedColourMaterial). */
export function createCarMaterial(nightGlow: NightGlow): MeshStandardNodeMaterial {
  return createBakedColourMaterial({
    name: 'car',
    nightGlow,
    roughness: 0.28,
    metalness: 0.1,
    glass: GLASS,
  });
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

/** One merged geometry per car model (body and wheels together), shared by every parked copy. */
const stillGeometry = new WeakMap<Object3D, BufferGeometry>();

function mergedGeometry(template: Object3D): BufferGeometry {
  let merged = stillGeometry.get(template);
  if (merged) return merged;
  template.updateMatrixWorld(true);
  const inverse = template.matrixWorld.clone().invert();
  const parts: BufferGeometry[] = [];
  template.traverse((n) => {
    const mesh = n as Mesh;
    if (!mesh.isMesh) return;
    parts.push(mesh.geometry.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld)));
  });
  merged = mergeGeometries(parts) ?? new BufferGeometry();
  stillGeometry.set(template, merged);
  return merged;
}

/**
 * A drawn car: placed from a VehicleState, front wheels turned by the
 * steering, all wheels rolling with the speed. A car standing still is drawn
 * as one merged mesh (one draw call instead of four), so a street of parked
 * cars stays cheap; it switches to the jointed version as soon as it moves.
 */
export class CarModel {
  readonly object = new Group();
  private readonly wheels: Object3D[] = [];
  private readonly front: Object3D[] = [];
  /** Wheel radius (m), for how fast they spin. */
  private readonly radius: number;
  private readonly jointed: Object3D;
  private readonly still: Mesh;
  private readonly body: Mesh[] = [];
  private readonly base: MeshStandardNodeMaterial;
  private painted: MeshStandardNodeMaterial | undefined;
  private pitch = 0;
  private tilt = 0;

  constructor(template: Object3D, material: MeshStandardNodeMaterial, wheelRadius = 0.27) {
    const car = template.clone();
    car.position.set(0, 0, 0);
    car.traverse((n) => {
      const mesh = n as Mesh;
      if (mesh.isMesh) {
        this.body.push(mesh);
        mesh.material = material;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    for (const name of WHEELS) {
      const wheel = car.getObjectByName(`${template.name}_${name}`);
      if (!wheel) continue;
      // Steer about y first, then roll about the wheel's own axle (x).
      wheel.rotation.order = 'YXZ';
      this.wheels.push(wheel);
      if ((FRONT as readonly string[]).includes(name)) this.front.push(wheel);
    }
    this.radius = wheelRadius;
    this.jointed = car;
    this.still = new Mesh(mergedGeometry(template), material);
    this.still.castShadow = true;
    this.still.receiveShadow = true;
    this.still.name = `${template.name}_still`;
    this.body.push(this.still);
    this.base = material;
    car.visible = false;
    this.object.add(car, this.still);
    this.object.name = `car-${template.name}`;
  }

  /** Paints the car (the colour is a tint over the baked colours); undefined gives back the factory colours. */
  setPaint(material: MeshStandardNodeMaterial | undefined): void {
    if (this.painted === material) return;
    this.painted = material;
    for (const mesh of this.body) mesh.material = material ?? this.base;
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
    this.jointed.visible = moving;
    this.still.visible = !moving;
    if (!moving) return;
    for (const w of this.front) w.rotation.y = state.steer;
    // Rolling forward (−z) turns the wheel's top toward −z: negative about x.
    for (const w of this.wheels) w.rotation.x -= distance / this.radius;
  }

  /** True while the jointed (moving) version is drawn. For tests. */
  get isMoving(): boolean {
    return this.jointed.visible;
  }

  /** For tests. */
  get wheelCount(): number {
    return this.wheels.length;
  }
}
