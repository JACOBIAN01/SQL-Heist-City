import {
  AdditiveBlending,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  NormalBlending,
  Sprite,
  type Scene,
} from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import { instancedDynamicBufferAttribute, smoothstep, uniform, uv } from 'three/tsl';
import { noMotion } from './noMotion';

/** One puff, spark or lick of flame as it is let go. Sizes in metres, speeds in m/s. */
export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Seconds it lives. */
  life: number;
  size: number;
  /** How much wider it is at the end of its life (×). */
  grow: number;
  /** 0xrrggbb. */
  color: number;
  alpha: number;
  /** Pull downward, m/s²; negative rises. */
  gravity: number;
}

/**
 * Soft round particles, all in one draw call.
 * Pattern: Object Pool — Why: a burnout lets go of dozens a second; a fixed set of typed arrays,
 * oldest reused first, means no garbage and a known worst case however wild the street gets.
 */
export class Particles {
  readonly points: Sprite;
  private readonly light = uniform(1);
  private readonly attributes: readonly InstancedBufferAttribute[];
  private readonly at: Float32Array;
  private readonly sizes: Float32Array;
  private readonly colors: Float32Array;
  private readonly motion: Float32Array;
  /** Per particle: age, life, size, grow, alpha, gravity. */
  private readonly facts: Float32Array;
  private next = 0;
  private live = 0;

  constructor(
    scene: Scene,
    private readonly capacity: number,
    glowing: boolean,
  ) {
    this.at = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.colors = new Float32Array(capacity * 4);
    this.motion = new Float32Array(capacity * 3);
    this.facts = new Float32Array(capacity * 6);
    const attribute = (array: Float32Array, size: number) =>
      new InstancedBufferAttribute(array, size).setUsage(DynamicDrawUsage);
    const at = attribute(this.at, 3);
    const size = attribute(this.sizes, 1);
    const colour = attribute(this.colors, 4);
    this.attributes = [at, size, colour];
    const material = new SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: glowing ? AdditiveBlending : NormalBlending,
    });
    material.positionNode = instancedDynamicBufferAttribute<'vec3'>(at, 'vec3');
    material.scaleNode = instancedDynamicBufferAttribute<'float'>(size, 'float');
    const own = instancedDynamicBufferAttribute<'vec4'>(colour, 'vec4').toVarying();
    material.colorNode = own.rgb.mul(this.light);
    material.opacityNode = own.a.mul(smoothstep(0.1, 1, uv().sub(0.5).length().mul(2)).oneMinus());
    // Motion is worked out from the mesh, which for a pool of quads is not where any of them is.
    material.mrtNode = noMotion();
    // One quad per particle: a point in WebGPU is never wider than a pixel.
    this.points = new Sprite(material);
    this.points.count = capacity;
    this.points.frustumCulled = false; // they are all over the street
    this.points.visible = false;
    scene.add(this.points);
  }

  get count(): number {
    return this.live;
  }

  /** How bright unlit smoke looks (dark at night). */
  setLight(light: number): void {
    this.light.value = light;
  }

  add(p: Particle): void {
    const i = this.next;
    this.next = (i + 1) % this.capacity;
    this.at.set([p.x, p.y, p.z], i * 3);
    this.motion.set([p.vx, p.vy, p.vz], i * 3);
    this.facts.set([0, p.life, p.size, p.grow, p.alpha, p.gravity], i * 6);
    this.colors[i * 4] = ((p.color >> 16) & 255) / 255;
    this.colors[i * 4 + 1] = ((p.color >> 8) & 255) / 255;
    this.colors[i * 4 + 2] = (p.color & 255) / 255;
  }

  update(dt: number): void {
    const { at, motion, facts } = this;
    let live = 0;
    for (let i = 0; i < this.capacity; i++) {
      const f = i * 6;
      const life = facts[f + 1] as number;
      if (life === 0) continue;
      const age = (facts[f] as number) + dt;
      facts[f] = age;
      if (age >= life) {
        facts[f + 1] = 0;
        this.sizes[i] = 0;
        this.colors[i * 4 + 3] = 0;
        continue;
      }
      live++;
      const m = i * 3;
      const t = age / life;
      motion[m + 1] = (motion[m + 1] as number) - (facts[f + 5] as number) * dt;
      for (let a = 0; a < 3; a++)
        at[m + a] = (at[m + a] as number) + (motion[m + a] as number) * dt;
      // Sparks bounce off the road instead of sinking into it.
      if ((at[m + 1] as number) < 0.02 && (motion[m + 1] as number) < 0) {
        at[m + 1] = 0.02;
        motion[m + 1] = (motion[m + 1] as number) * -0.35;
      }
      this.sizes[i] = (facts[f + 2] as number) * (1 + (facts[f + 3] as number) * t);
      this.colors[i * 4 + 3] = (facts[f + 4] as number) * (1 - t);
    }
    const was = this.live;
    this.live = live;
    this.points.visible = live > 0;
    if (live === 0 && was === 0) return;
    for (const a of this.attributes) a.needsUpdate = true;
  }
}
