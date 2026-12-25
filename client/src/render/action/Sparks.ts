import type { Scene } from 'three';
import { attribute, smoothstep } from 'three/tsl';
import { glowOf } from './Puffs';
import { STREAK_STRIDE as STRIDE, sendStreaks, streakMesh } from './streaks';

export interface Spark {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly life: number;
  /** Half its width (m). */
  readonly thick?: number;
}

const GRAVITY = 11;
/** What the air takes of the speed (1/s), and what is left after touching the road. */
const DRAG = 1.1;
const BOUNCE = 0.38;
/** A streak is as long as the way it goes in this time (s), about what an eye sees at once. */
const TRAIL = 0.03;

/**
 * Glowing splinters that fly in bows, bounce off the road and burn out (62.1): each a streak along
 * the way it flies, in one draw call.
 * Pattern: Object Pool — see Puffs.
 */
export class Sparks {
  private readonly art: ReturnType<typeof streakMesh>;
  /** Per spark: place, speed, age, life, thickness, the floor under it. */
  private readonly facts: Float32Array;
  private next = 0;
  private live = 0;

  constructor(
    scene: Scene,
    private readonly capacity = 500,
  ) {
    this.facts = new Float32Array(capacity * 10);
    this.art = streakMesh('sparks', capacity, () => {
      // Place and thickness; speed and heat.
      const at = attribute<'vec4'>('aA', 'vec4');
      const way = attribute<'vec4'>('aB', 'vec4');
      const half = way.xyz.mul(TRAIL / 2);
      return {
        tail: at.xyz.sub(half),
        head: at.xyz.add(half),
        thick: at.w,
        colour: glowOf(way.w).mul(1.6),
        alpha: smoothstep(0, 0.35, way.w),
      };
    });
    scene.add(this.art.mesh);
  }

  get mesh() {
    return this.art.mesh;
  }

  get count(): number {
    return this.live;
  }

  /** `floor` is the height it bounces at. */
  add(s: Spark, floor: number): void {
    this.facts.set(
      [s.x, s.y, s.z, s.vx, s.vy, s.vz, 0, s.life, s.thick ?? 0.006, floor],
      this.next * 10,
    );
    this.next = (this.next + 1) % this.capacity;
  }

  update(dt: number): void {
    const { facts: f } = this;
    const out = this.art.own.array as Float32Array;
    const slower = Math.exp(-DRAG * dt);
    let live = 0;
    for (let i = 0; i < this.capacity; i++) {
      const o = i * 10;
      const life = f[o + 7] as number;
      if (life === 0) continue;
      const age = (f[o + 6] as number) + dt;
      f[o + 6] = age;
      if (age >= life) {
        f[o + 7] = 0;
        continue;
      }
      f[o + 4] = (f[o + 4] as number) - GRAVITY * dt;
      const w = live++ * STRIDE;
      for (let a = 0; a < 3; a++) {
        const v = (f[o + 3 + a] as number) * slower;
        f[o + 3 + a] = v;
        out[w + a] = f[o + a] = (f[o + a] as number) + v * dt;
      }
      const floor = (f[o + 9] as number) + 0.01;
      if ((f[o + 1] as number) < floor && (f[o + 4] as number) < 0) {
        out[w + 1] = f[o + 1] = floor;
        for (let a = 0; a < 3; a++) f[o + 3 + a] = (f[o + 3 + a] as number) * BOUNCE;
        f[o + 4] = -(f[o + 4] as number);
      }
      out[w + 3] = f[o + 8] as number;
      out[w + 4] = f[o + 3] as number;
      out[w + 5] = f[o + 4] as number;
      out[w + 6] = f[o + 5] as number;
      // White-hot at first, then yellow, orange and dark.
      out[w + 7] = 1.5 * (1 - age / life);
    }
    this.live = live;
    sendStreaks(this.art, live);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
