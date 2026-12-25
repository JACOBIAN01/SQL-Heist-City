import type { Scene } from 'three';
import { attribute, vec3 } from 'three/tsl';
import { STREAK_STRIDE as STRIDE, sendStreaks, streakMesh } from './action/streaks';

type Place = { readonly x: number; readonly y: number; readonly z: number };

/** Slower than a real bullet (m/s), or no frame would ever show one. */
const SPEED = 330;
/** Length of the streak behind it (m), and the least time (s) it is seen, even right up a wall. */
const TAIL = 9;
const LEAST = 0.045;
const THICK = 0.011;

/**
 * Bullets you can see fly: a hot streak from the gun to where the shot ended.
 * Pattern: Object Pool — Why: shots are frequent (a shotgun fires 8 per trigger pull); a fixed set
 * in one draw call means no garbage mid-fight.
 */
export class Tracers {
  private readonly art: ReturnType<typeof streakMesh>;
  /** Per bullet: from, the way it flies, how far, age, life. */
  private readonly facts: Float32Array;
  private next = 0;
  private live = 0;

  constructor(
    scene: Scene,
    private readonly size = 64,
  ) {
    this.facts = new Float32Array(size * 9);
    this.art = streakMesh('tracers', size, () => {
      const tail = attribute<'vec4'>('aA', 'vec4');
      const head = attribute<'vec4'>('aB', 'vec4');
      return {
        tail: tail.xyz,
        head: head.xyz,
        thick: tail.w,
        colour: vec3(5, 3.2, 1.3),
        alpha: head.w,
      };
    });
    scene.add(this.art.mesh);
  }

  get activeCount(): number {
    return this.live;
  }

  add(from: Place, to: Place): void {
    const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
    const far = Math.hypot(dx, dy, dz) || 0.001;
    this.facts.set(
      [
        from.x,
        from.y,
        from.z,
        dx / far,
        dy / far,
        dz / far,
        far,
        0,
        Math.max(LEAST, (far + TAIL) / SPEED),
      ],
      this.next * 9,
    );
    this.next = (this.next + 1) % this.size;
  }

  update(dtSeconds: number): void {
    const { facts: f } = this;
    const out = this.art.own.array as Float32Array;
    let live = 0;
    for (let i = 0; i < this.size; i++) {
      const o = i * 9;
      const life = f[o + 8] as number;
      if (life === 0) continue;
      const age = (f[o + 7] as number) + dtSeconds;
      f[o + 7] = age;
      if (age >= life) {
        f[o + 8] = 0;
        continue;
      }
      const far = f[o + 6] as number;
      const flown = ((far + TAIL) * age) / life;
      const head = Math.min(far, flown);
      const tail = Math.max(0, Math.min(far, flown - TAIL));
      const w = live++ * STRIDE;
      for (let a = 0; a < 3; a++) {
        const [at, way] = [f[o + a] as number, f[o + 3 + a] as number];
        out[w + a] = at + way * tail;
        out[w + 4 + a] = at + way * head;
      }
      out[w + 3] = THICK;
      out[w + 7] = 1 - 0.5 * (age / life);
    }
    this.live = live;
    sendStreaks(this.art, live);
  }
}
