import type { Node } from 'three/webgpu';
import {
  Fn,
  If,
  cameraPosition,
  exp,
  float,
  mix,
  output,
  positionWorld,
  smoothstep,
  time,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import { cloudStuff } from './sky/Clouds';
import { skyBehind } from './skyLight';

/** How far you can see in clear air (m). */
export const CLEAR_VISIBILITY = 2000;
/** How far you can see now (m): at this distance a thing is almost all haze. */
export const visibility = uniform(CLEAR_VISIBILITY);

/** The haze lies low: this much higher (m), it is a third as thick. */
const HEIGHT = 90;
/** Haze left of a thing at the end of what you can see: e to the minus this. */
const THICK = 3;
/** Fog banks: the repeat of their pattern, and how far off single ones are told apart (m). */
const BANK = 85;
const BANKS_TO = 60;

/**
 * Air between you and what you look at (54.5): thicker with distance, thinner with height, and the
 * colour of the sky behind it, so far streets melt into the sky at any hour and glow under the sun.
 */
export const hazeNode = (): Node<'vec4'> =>
  Fn(() => {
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
    // Fog comes in banks that drift through the streets; clear air is even.
    const foggy = smoothstep(150, 450, visibility).oneMinus().toVar();
    const bank = float(1).toVar();
    If(foggy.greaterThan(0.01), () => {
      const drift = vec3(time.mul(1.1), time.mul(-0.12), time.mul(0.6));
      const at = cameraPosition.add(direction.mul(distance.min(BANKS_TO)));
      const stuff = cloudStuff(
        at
          .add(drift)
          .mul(vec3(1, 2.2, 1))
          .div(BANK),
      );
      bank.assign(mix(float(1), stuff.mul(2.4).add(0.35), foggy.mul(0.7)));
    });
    const seen = exp(distance.mul(mean).mul(bank).mul(-THICK).div(visibility));
    return vec4(mix(skyBehind(direction), output.rgb, seen), output.a);
  })() as unknown as Node<'vec4'>;

/** The visibility that `fog` (0 to 1) leaves; `least` is what the thickest fog leaves (m). */
export function visibilityIn(fog: number, least: number): number {
  return CLEAR_VISIBILITY * (least / CLEAR_VISIBILITY) ** (Math.min(1, Math.max(0, fog)) ** 0.5);
}

/**
 * How much of the sky itself you still see in a direction, 0 to 1: all of it in clear air, none
 * from inside thick fog.
 */
export const skyThrough = (direction: Node<'vec3'>): Node<'float'> => {
  const more = float(1)
    .div(visibility)
    .sub(1 / CLEAR_VISIBILITY)
    .max(0);
  return exp(more.mul(-THICK * HEIGHT).div(direction.y.max(0.04)));
};
