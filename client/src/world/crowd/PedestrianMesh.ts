import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  type Scene,
} from 'three';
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
    const attribute = () =>
      new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
    this.frame = attribute();
    this.colours = baked.paint.attributes.map(attribute);
    const geometry = baked.geometry;
    geometry.setAttribute('aFrame', this.frame);
    baked.paint.attributes.forEach((name, i) =>
      geometry.setAttribute(name, this.colours[i] as InstancedBufferAttribute),
    );
    this.mesh = new InstancedMesh(geometry, material(baked), capacity);
    this.mesh.name = 'pedestrians';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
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
    this.frame.setXYZ(i, start + from, start + to, along - Math.floor(along));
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
    (this.mesh.material as MeshLambertMaterial).dispose();
  }
}

function material(baked: BakedPedestrian): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ name: 'pedestrian' });
  m.customProgramCacheKey = () => `heist-pedestrian-${baked.paint.key}`;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPoses = { value: baked.poses };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform highp sampler2D uPoses;
attribute float region;
attribute vec3 aFrame;
vec3 posed(float frame, int row) {
  return texelFetch(uPoses, ivec2(gl_VertexID, int(frame + 0.5) * 2 + row), 0).xyz;
}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        'vec3 objectNormal = normalize(mix(posed(aFrame.x, 1), posed(aFrame.y, 1), aFrame.z));',
      )
      .replace(
        '#include <begin_vertex>',
        'vec3 transformed = mix(posed(aFrame.x, 0), posed(aFrame.y, 0), aFrame.z);',
      );
    baked.paint.patch(shader);
  };
  return m;
}
