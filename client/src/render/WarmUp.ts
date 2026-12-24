import { Matrix4, type Material, type Mesh, type Object3D, type Scene } from 'three';
import { FOR_LATER } from './shaderQueue';

/** How often the scene is looked through for kinds of things not drawn yet (frames). */
const LOOK_EVERY = 20;
const NOWHERE = new Matrix4().makeScale(0, 0, 0);

/** Things of one kind are drawn by one shader: the same material on the same sort of mesh. */
function kindOf(mesh: Mesh, material: Material): string {
  const flags = mesh as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
  return [
    material.uuid,
    Object.keys(mesh.geometry.attributes).sort().join(),
    Object.keys(mesh.geometry.morphAttributes).length,
    flags.isInstancedMesh ? 'i' : flags.isSkinnedMesh ? 's' : '',
    mesh.castShadow,
    mesh.receiveShadow,
  ].join('|');
}

/**
 * Draws one of every kind of thing in the scene before it is first seen, shrunk to nothing, one a
 * frame. Why: its shader is made when a thing is first drawn, which takes up to a second. Turning
 * a corner in a chase is the wrong moment for that; the first seconds of a match are not.
 */
export class WarmUp {
  private readonly known = new Set<string>();
  private readonly waiting: Mesh[] = [];
  private drawn: Object3D | undefined;
  private frame = 0;

  constructor(private readonly scene: Scene) {}

  /** Kinds still to be drawn. */
  get left(): number {
    return this.waiting.length;
  }

  /** Call before each frame. */
  update(): void {
    this.drawn?.removeFromParent();
    this.drawn = undefined;
    if (this.waiting.length === 0 && this.frame++ % LOOK_EVERY === 0) this.look();
    const next = this.waiting.shift();
    if (!next) return;
    const copy = next.clone(false);
    copy.visible = true;
    copy.userData = { [FOR_LATER]: true };
    copy.frustumCulled = false;
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(NOWHERE);
    this.scene.add((this.drawn = copy));
  }

  private look(): void {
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
