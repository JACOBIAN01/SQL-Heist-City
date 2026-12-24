import type { Node } from 'three/webgpu';
import { cameraPosition, exp, float, mix, output, positionWorld, uniform, vec4 } from 'three/tsl';
import { skyBehind } from './skyLight';

/** How far you can see now (m): at this distance a thing is almost all haze. */
export const visibility = uniform(1000);

/** The haze lies low: this much higher (m), it is a third as thick. */
const HEIGHT = 90;
/** Haze left of a thing at the end of what you can see: e to the minus this. */
const THICK = 3;

/**
 * Air between you and what you look at (54.5): thicker with distance, thinner with height, and the
 * colour of the sky behind it, so far streets melt into the sky at any hour and glow under the sun.
 */
export function hazeNode(): Node<'vec4'> {
  const ray = positionWorld.sub(cameraPosition);
  const distance = ray.length().toVar();
  const direction = ray.div(distance);
  // The mean of exp(−height / HEIGHT) along the line of sight.
  const climb = ray.y.div(HEIGHT);
  const level = climb.abs().lessThan(0.001);
  const safe = level.select(float(0.001), climb);
  const mean = exp(cameraPosition.y.div(-HEIGHT)).mul(
    level.select(float(1), exp(safe.negate()).oneMinus().div(safe)),
  );
  const seen = exp(distance.mul(mean).mul(-THICK).div(visibility));
  return vec4(mix(skyBehind(direction), output.rgb, seen), output.a);
}

/** Clear air, and how much of what weather leaves you is a matter of the game's settings. */
export const CLEAR_VISIBILITY = 1000;
/** The visibility that `fog` (0 to 1) leaves; `least` is what the thickest fog leaves (m). */
export function visibilityIn(fog: number, least: number): number {
  return CLEAR_VISIBILITY * (least / CLEAR_VISIBILITY) ** (Math.min(1, Math.max(0, fog)) ** 0.5);
}
