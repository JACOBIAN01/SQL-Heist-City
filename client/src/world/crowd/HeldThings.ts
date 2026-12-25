import {
  BoxGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type BufferGeometry,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BakedPedestrian } from './bakePedestrian';
import type { Move } from './moves';
import { posesAt, type Figure } from './PedestrianMesh';

type Thing = 'phone' | 'cup';
/** What somebody has in their right hand while they do this. */
const HELD: Partial<Record<Move, Thing>> = {
  text: 'phone',
  call: 'phone',
  photo: 'phone',
  drink: 'cup',
};
const MOST = 48;

/** In the hand's own space: +y toward the fingers, +z toward the thumb, the palm on the −x side. */
function phone(): BufferGeometry {
  const back = new BoxGeometry(0.009, 0.148, 0.072);
  const glass = new BoxGeometry(0.001, 0.138, 0.066).translate(-0.005, 0, 0);
  return (mergeGeometries([back, glass], true) as BufferGeometry)
    .rotateX(0.35)
    .translate(-0.026, 0.085, 0.012);
}

function cup(): BufferGeometry {
  const paper = new CylinderGeometry(0.041, 0.031, 0.11, 14);
  const lid = new CylinderGeometry(0.039, 0.043, 0.014, 14).translate(0, 0.06, 0);
  return (mergeGeometries([paper, lid], true) as BufferGeometry)
    .rotateX(Math.PI / 2)
    .translate(-0.05, 0.075, 0.005);
}

/**
 * Phones and paper cups in the hands of the people close by: one draw call for each kind and part.
 * Why: the recordings were made with something in the hand, and a hand that holds nothing is odd.
 */
export class HeldThings {
  private readonly meshes: Readonly<Record<Thing, InstancedMesh>>;
  private readonly between = { from: 0, to: 0, share: 0 };
  private readonly place = new Matrix4();
  private readonly hand = new Matrix4();
  private readonly next = new Matrix4();

  constructor(scene: Scene) {
    const make = (
      name: Thing,
      geometry: BufferGeometry,
      materials: ConstructorParameters<typeof InstancedMesh>[1],
    ) => {
      const mesh = new InstancedMesh(geometry, materials, MOST);
      mesh.name = `held-${name}`;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    };
    this.meshes = {
      phone: make('phone', phone(), [
        new MeshStandardMaterial({ color: 0x111318, roughness: 0.35 }),
        new MeshBasicMaterial({ color: 0x9cc4e0 }),
      ]),
      cup: make('cup', cup(), [
        new MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.8 }),
        new MeshStandardMaterial({ color: 0x3a2b22, roughness: 0.5 }),
      ]),
    };
  }

  begin(): void {
    this.meshes.phone.count = this.meshes.cup.count = 0;
  }

  /** Somebody is drawn: whatever they hold goes into their hand. */
  add(f: Figure, baked: BakedPedestrian): void {
    const thing = HELD[f.move];
    // It is there once the hand has closed on it.
    if (!thing || f.left > 0.5) return;
    const mesh = this.meshes[thing];
    if (mesh.count >= MOST) return;
    const { between, hand, next, place } = this;
    posesAt(baked, f.move, f.time, between);
    baked.handAt(between.from, hand);
    baked.handAt(between.to, next);
    for (let e = 0; e < 16; e++)
      hand.elements[e] =
        (hand.elements[e] as number) * (1 - between.share) +
        (next.elements[e] as number) * between.share;
    place.makeRotationY(f.at.heading).setPosition(f.at.x, f.at.y, f.at.z);
    mesh.setMatrixAt(mesh.count++, place.multiply(hand));
  }

  end(): void {
    for (const mesh of Object.values(this.meshes)) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = mesh.visible;
    }
  }

  dispose(): void {
    for (const mesh of Object.values(this.meshes)) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      for (const m of [mesh.material].flat()) m.dispose();
    }
  }
}
