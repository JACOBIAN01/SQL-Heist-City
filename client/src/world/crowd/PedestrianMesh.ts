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

const SKINS = [0xf0c8a4, 0xd9a27a, 0xb07a52, 0x8a5a3a, 0x5e3b26];
const TROUSERS = [0x2c3e50, 0x3b3b40, 0x5b4a3a, 0x1f2a44, 0x6b6f76];
const HAIR = [0x1b1410, 0x3a2616, 0x6b4423, 0x9a9a9a, 0x2a1c14];
const SHOES = 0x1d1d20;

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
  /** Picks skin, trousers and hair. */
  readonly seed: number;
}

/**
 * Every passer-by of one build, animated, in one draw call (43.1). The poses are read from the
 * texture {@link bakePedestrian} made; an instance only says which two it is between.
 * Pattern: Flyweight — Why: a hundred people share one body and one set of moves; what is their
 * own is a place, a moment and four colours.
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
    this.colours = [attribute(), attribute(), attribute(), attribute()];
    const geometry = baked.geometry;
    geometry.setAttribute('aFrame', this.frame);
    ['aSkin', 'aShirt', 'aTrousers', 'aHair'].forEach((name, i) =>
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
    const pick = (set: readonly number[], salt: number) =>
      set[(f.seed * salt + (f.seed >> 3)) % set.length] as number;
    [pick(SKINS, 7), f.shirt, pick(TROUSERS, 5), pick(HAIR, 3)].forEach((hex, k) => {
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
  m.customProgramCacheKey = () => 'heist-pedestrian';
  const shoes = new Color(SHOES);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPoses = { value: baked.poses };
    shader.uniforms.uShoes = { value: shoes };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform highp sampler2D uPoses;
uniform vec3 uShoes;
attribute float region;
attribute vec3 aFrame;
attribute vec3 aSkin;
attribute vec3 aShirt;
attribute vec3 aTrousers;
attribute vec3 aHair;
varying vec3 vPart;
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
        `vec3 transformed = mix(posed(aFrame.x, 0), posed(aFrame.y, 0), aFrame.z);
vPart = region < 0.5 ? aSkin : region < 1.5 ? aShirt : region < 2.5 ? aTrousers : region < 3.5 ? uShoes : aHair;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPart;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= vPart;',
      );
  };
  return m;
}
