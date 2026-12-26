import { Matrix4, type InstancedMesh, type Material, type Mesh, type Scene } from 'three';
import { FOR_LATER } from './shaderQueue';

/** How often the scene is looked through for kinds of things not drawn yet (frames). */
const LOOK_EVERY = 20;
/** While you play one is drawn every so many frames: each takes some 50 ms, and two in a row show. */
const REST = 15;
/** Behind the loading screen nobody minds: as many as fit into this time (ms). */
const HURRY_MS = 100;
const NOWHERE = new Matrix4().makeScale(0, 0, 0);

/** Things of one kind are drawn by one shader: the same material on the same sort of mesh. */
function kindOf(mesh: Mesh, material: Material): string {
  const flags = mesh as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
  return [
    material.uuid,
    // Three.js writes a shader for each of these meshes, however alike they are.
    flags.isInstancedMesh ? mesh.uuid : '',
    Object.keys(mesh.geometry.attributes).sort().join(),
    Object.keys(mesh.geometry.morphAttributes).length,
    flags.isInstancedMesh ? 'i' : flags.isSkinnedMesh ? 's' : '',
    mesh.castShadow,
    mesh.receiveShadow,
  ].join('|');
}

/**
 * Draws one of every kind of thing in the scene before it is first seen, shrunk to nothing. Why:
 * its shader is made when a thing is first drawn, which takes up to a second. Turning a corner in
 * a chase is the wrong moment for that; the loading screen is the right one.
 */
export class WarmUp {
  private readonly known = new Set<string>();
  private readonly waiting: Mesh[] = [];
  private readonly putBack: (() => void)[] = [];
  private frame = 0;
  private rested = 0;
  private looked = false;
  /** How many are drawn a frame behind the loading screen: more for as long as that goes well. */
  private atOnce = 1;

  constructor(private readonly scene: Scene) {}

  /** Kinds still to be drawn. */
  get left(): number {
    return this.waiting.length;
  }

  /** All that is in the scene has been drawn once. */
  get done(): boolean {
    return this.looked && this.waiting.length === 0;
  }

  /** Call before each frame. `hurry` behind the loading screen; `frameMs` is how long the last frame took. */
  before(hurry = false, frameMs = 0): void {
    if (this.waiting.length === 0 && (hurry || this.frame % LOOK_EVERY === 0)) this.look();
    this.frame++;
    if (hurry) {
      this.atOnce = frameMs > HURRY_MS ? Math.max(1, this.atOnce >> 1) : this.atOnce + 1;
    } else {
      this.atOnce = 1;
      if (this.rested++ < REST) return;
    }
    for (let i = 0; i < this.atOnce; i++) {
      const next = this.waiting.shift();
      if (!next) return;
      this.rested = 0;
      if ((next as InstancedMesh).isInstancedMesh) this.lend(next as InstancedMesh);
      else this.copy(next);
    }
  }

  /** Call after each frame: everything is as it was. */
  after(): void {
    for (let undo = this.putBack.pop(); undo; undo = this.putBack.pop()) undo();
  }

  private copy(mesh: Mesh): void {
    const { userData } = mesh;
    // Three.js copies this by writing it out as text, whole pictures too: up to a quarter second.
    mesh.userData = {};
    const copy = mesh.clone(false);
    mesh.userData = userData;
    copy.visible = true;
    copy.userData = { ...userData, [FOR_LATER]: true };
    copy.frustumCulled = false;
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(NOWHERE);
    this.scene.add(copy);
    this.putBack.push(() => copy.removeFromParent());
  }

  /** A copy would get a shader of its own, so the mesh itself is drawn, with none of its things. */
  private lend(mesh: InstancedMesh): void {
    const { parent, visible, frustumCulled, count, userData } = mesh;
    if (!parent) return;
    const place = parent.children.indexOf(mesh);
    this.scene.add(mesh);
    Object.assign(mesh, { visible: true, frustumCulled: false, count: 0 });
    mesh.userData = { ...userData, [FOR_LATER]: true };
    this.putBack.push(() => {
      parent.add(mesh);
      parent.children.splice(place, 0, ...parent.children.splice(-1));
      Object.assign(mesh, { visible, frustumCulled, count, userData });
    });
  }

  private look(): void {
    this.looked = true;
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const kind = kindOf(mesh, mesh.material);
      if (this.known.has(kind)) return;
      this.known.add(kind);
      this.waiting.push(mesh);
    });
  }
}
