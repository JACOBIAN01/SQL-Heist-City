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
import { PedestrianMesh, type Figure } from './PedestrianMesh';

/** Kerb height: people walk on the sidewalk, 0.15 m above the asphalt. */
const KERB = 0.15;
/** Going down is quicker than the clip (which was made for something slower); getting up is it backwards. */
const FALL_RATE = 2.2;
const RISE_SECONDS = 0.9;
const RISE_RATE = 2.4 / RISE_SECONDS;
/** A walker's clip covers this much ground a second (m/s) at its own speed. */
const WALK_RATE = 1.05;
/** Further than this (m) nobody can see into a car. */
const DRIVER_SEEN = 45;
const DRIVER_SHIRTS = [0x34495e, 0x7f8c8d, 0xc0392b, 0x2980b9, 0xecf0f1, 0x27ae60];

/** A person as three boxes (legs, torso, head), about 1.7 m tall: far away, or before the bodies have loaded. */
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

/**
 * Draws the crowd (Phases 29.1 and 43.1): animated people near the viewer, one draw call per kind
 * of body; box figures beyond, one more. Only those within the draw radius are placed each frame.
 */
export class CrowdRenderer {
  private readonly boxes: InstancedMesh;
  private bodies: readonly PedestrianMesh[] = [];
  private officer: PedestrianMesh | undefined;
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
  }

  /** The bodies arrived: people near you are people from now on. */
  setBodies(baked: readonly BakedPedestrian[]): void {
    for (const b of this.bodies) b.dispose();
    this.bodies = baked.map((b) => new PedestrianMesh(this.scene, b, this.capacity));
  }

  /** Who sits in patrol cars from now on; before, it is anybody. */
  setOfficer(baked: BakedPedestrian): void {
    this.officer?.dispose();
    this.officer = new PedestrianMesh(this.scene, baked, this.capacity);
  }

  /** Places everyone in range. Call once a frame, after the model moved on. */
  update(
    viewer: { x: number; z: number },
    dtSeconds: number,
    drivers: Iterable<SeatedDriver> = [],
  ): void {
    const { drawRadius, detailRadius } = this.settings();
    this.time += dtSeconds;
    let near = 0;
    let far = 0;
    const kinds = this.officer ? [...this.bodies, this.officer] : this.bodies;
    for (const b of kinds) b.begin();
    for (const p of this.model.near(viewer, drawRadius)) {
      const body = this.bodies[p.id % Math.max(1, this.bodies.length)];
      if (body && Math.hypot(p.x - viewer.x, p.z - viewer.z) <= detailRadius) {
        body.add(this.figure(p));
        near++;
      } else if (far < this.boxes.instanceMatrix.count) this.placeBox(far++, p);
    }
    for (const d of drivers) {
      if (Math.hypot(d.x - viewer.x, d.z - viewer.z) > DRIVER_SEEN) continue;
      const body =
        (d.officer ? this.officer : undefined) ??
        this.bodies[d.id % Math.max(1, this.bodies.length)];
      body?.add({
        x: d.x,
        y: 0.05,
        z: d.z,
        heading: d.yaw + Math.PI,
        move: 'sit',
        time: 0,
        shirt: DRIVER_SHIRTS[d.id % DRIVER_SHIRTS.length] as number,
        seed: d.id,
      });
    }
    for (const b of kinds) b.end();
    this.boxes.count = far;
    this.boxes.instanceMatrix.needsUpdate = true;
    if (this.boxes.instanceColor) this.boxes.instanceColor.needsUpdate = true;
    this.drawn = { near, far };
  }

  private figure(p: PedPose): Figure {
    const own = { x: p.x, y: KERB, z: p.z, heading: p.heading, shirt: p.tint, seed: p.id };
    if (p.act === 'down') {
      const rising = p.downLeft < RISE_SECONDS;
      const time = rising ? p.downLeft * RISE_RATE : p.downSince * FALL_RATE;
      return { ...own, move: 'down', time };
    }
    const rate = p.act === 'walk' ? WALK_RATE : 1;
    return { ...own, move: p.act, time: this.time * rate + p.phase };
  }

  private placeBox(slot: number, p: PedPose): void {
    // Steps bounce a little; running people bounce faster and lean into it.
    const bob = p.moving
      ? Math.abs(Math.sin(this.time * (p.fleeing ? 11 : 6) + p.phase)) * 0.05
      : 0;
    const down = p.act === 'down';
    this.dummy.position.set(p.x, KERB + bob, p.z);
    this.dummy.rotation.set(down ? -1.4 : p.fleeing ? 0.18 : 0, p.heading, 0, 'YXZ');
    this.dummy.updateMatrix();
    this.boxes.setMatrixAt(slot, this.dummy.matrix);
    this.boxes.setColorAt(slot, this.colour.setHex(p.tint));
  }

  dispose(): void {
    for (const b of this.bodies) b.dispose();
    this.officer?.dispose();
    this.boxes.removeFromParent();
    this.boxes.geometry.dispose();
    (this.boxes.material as MeshStandardMaterial).dispose();
  }
}
