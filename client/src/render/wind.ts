import { uniform, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** Seconds the wind has blown, and how hard it does: 0 still, 1 a storm. */
const clock = uniform(0);
const strength = uniform(0.3);

/** The way it blows, of length 1. Litter, rain, trees and waves agree on it. */
export const WIND_WAY = { x: 0.92, z: 0.39 } as const;

/** Once a frame. With `calm` (less motion asked for) nothing sways. */
export function blow(seconds: number, rain: number, calm: boolean): void {
  if (calm) return;
  const now = 0.3 + 0.7 * rain;
  strength.value += (now - strength.value) * Math.min(1, seconds * 0.4);
  // Harder wind also moves things faster; adding it up keeps that from ever jumping.
  clock.value += seconds * (0.75 + 0.75 * strength.value);
}

/**
 * Where the wind pushes something at `at` in the world that may move `far` metres: a slow lean with
 * the gusts, which travel over the land, and a quick tremble on top.
 */
export function swayAt(at: Node<'vec3'>, far: Node<'float'>, tremble: Node<'float'>): Node<'vec3'> {
  const along = at.x.mul(WIND_WAY.x).add(at.z.mul(WIND_WAY.z));
  const gust = clock.mul(0.9).sub(along.mul(0.06)).sin().mul(0.5).add(0.5);
  const lean = gust
    .mul(0.75)
    .add(0.2)
    .add(clock.mul(2.3).add(at.x.mul(0.4)).sin().mul(0.12));
  const quick = clock.mul(7).add(at.x.mul(3.1)).add(at.y.mul(4.3)).toVar();
  const shake = vec3(quick.sin(), quick.mul(1.31).cos(), quick.mul(0.83).sin())
    .mul(tremble)
    .mul(gust.mul(0.7).add(0.3));
  return vec3(WIND_WAY.x, 0, WIND_WAY.z).mul(lean.mul(far)).add(shake).mul(strength);
}
