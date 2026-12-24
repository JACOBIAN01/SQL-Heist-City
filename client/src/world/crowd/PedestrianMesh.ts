import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Object3D,
  type Scene,
} from 'three';
import { attribute, ivec2, mix, positionLocal, textureLoad, vec3, vertexIndex } from 'three/tsl';
import { ShapedStandardMaterial } from '../../render/shapedMaterials';
import type { BakedPedestrian, Move } from './bakePedestrian';

/** One figure to draw this frame. */
export interface Figure {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** 0 faces +z. */
  readonly heading: number;
  readonly move: Move;
  /** Seconds into the move. */
  readonly time: number;
  readonly shirt: number;
  /** Picks what is their own: skin, trousers and hair, or how their clothes are washed. */
  readonly seed: number;
}

/**
 * Every passer-by of one build, animated, in one draw call (43.1). The poses are read from the
 * texture {@link bakePedestrian} made; an instance only says which two it is between.
 * Pattern: Flyweight — Why: a hundred people share one body and one set of moves; what is their
 * own is a place, a moment and a few colours (see PedestrianPaint).
 */
export class PedestrianMesh {
  readonly mesh: InstancedMesh;
  private readonly frame: InstancedBufferAttribute;
  private readonly colours: readonly InstancedBufferAttribute[];
  private readonly dummy = new Object3D();
  private readonly colour = new Color();
  private count = 0;

  constructor(
    scene: Scene,
    private readonly baked: BakedPedestrian,
    private readonly capacity: number,
  ) {
    const attribute = (size: 3 | 4) =>
      new InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(
        DynamicDrawUsage,
      );
    /** Which two poses, how far between them, and which way the figure faces. */
    this.frame = attribute(4);
    this.colours = baked.paint.attributes.map(() => attribute(3));
    const geometry = baked.geometry;
    geometry.setAttribute('aFrame', this.frame);
    baked.paint.attributes.forEach((name, i) =>
      geometry.setAttribute(name, this.colours[i] as InstancedBufferAttribute),
    );
    this.mesh = new InstancedMesh(geometry, material(baked), capacity);
    this.mesh.name = 'pedestrians';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  begin(): void {
    this.count = 0;
  }

  add(f: Figure): void {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    this.dummy.position.set(f.x, f.y, f.z);
    this.dummy.rotation.set(0, f.heading, 0);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(i, this.dummy.matrix);
    const { start, count, seconds, loop } = this.baked.moves[f.move];
    const along = Math.max(0, f.time / seconds) * (loop ? count : count - 1);
    const from = loop ? Math.floor(along) % count : Math.min(count - 1, Math.floor(along));
    const to = loop ? (from + 1) % count : Math.min(count - 1, from + 1);
    this.frame.setXYZW(i, start + from, start + to, along - Math.floor(along), f.heading);
    this.baked.paint.colours(f).forEach((hex, k) => {
      this.colour.setHex(hex);
      this.colours[k]?.setXYZ(i, this.colour.r, this.colour.g, this.colour.b);
    });
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count === 0) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.frame.needsUpdate = true;
    for (const c of this.colours) c.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.baked.poses.dispose();
    (this.mesh.material as ShapedStandardMaterial).dispose();
  }
}

function material(baked: BakedPedestrian): ShapedStandardMaterial {
  const m = new ShapedStandardMaterial({ name: 'pedestrian', roughness: 0.9 });
  const frame = attribute<'vec4'>('aFrame', 'vec4');
  /** One column per vertex; two rows per frame, the positions and then the normals. */
  const posed = (row: 0 | 1) => {
    const at = (f: typeof frame.x) =>
      textureLoad(baked.poses, ivec2(vertexIndex.toInt(), f.add(0.5).toInt().mul(2).add(row))).xyz;
    return mix(at(frame.x), at(frame.y), frame.z);
  };
  m.shapePositionNode = posed(0);
  m.shapeNormalNode = posed(1).normalize();
  // The shadow map draws with a material of its own, which knows only where the figure stands: the
  // mesh itself has every vertex at zero. So its shadow is posed and turned here once more.
  const [s, c] = [frame.w.sin(), frame.w.cos()];
  const p = posed(0);
  m.castShadowPositionNode = positionLocal.add(
    vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s))),
  );
  m.colorNode = baked.paint.colour();
  return m;
}
