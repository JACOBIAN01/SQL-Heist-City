import { float, positionWorld, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { hollows } from '../../render/wetGround';

/** Seconds the sea has moved: the waves, the foam and the wet sand all go by it. */
export const seaClock = uniform(0);

/** Seconds from one wave to the next. */
export const WAVE_EVERY = 7.4;
/** How far up the flat sand the longest waves run (m), and how far it stays wet. */
const RUN = 4.2;
const WET = 10;

/** Waves do not come in as one straight line: this many seconds early or late along the beach. */
export const lateAt = (x: Node<'float'>): Node<'float'> =>
  texture(hollows(), vec2(x.div(210), float(0.37)))
    .r.mul(9)
    .add(x.mul(0.05).sin().mul(0.7));

/** How far up the sand the water is at `x` now (m past the edge of the sea). */
export function runUp(x: Node<'float'>): Node<'float'> {
  const t = seaClock.add(lateAt(x)).div(WAVE_EVERY).fract();
  // Rushes up, stops, and drains away slowly.
  const up = smoothstep(0, 0.28, t).mul(smoothstep(0.34, 1, t).oneMinus());
  const own = seaClock.add(lateAt(x)).div(WAVE_EVERY).floor().mul(0.618).fract();
  const teeth = texture(hollows(), positionWorld.xz.div(19)).r.sub(0.5).mul(1.6);
  return up.mul(own.mul(0.45).add(0.55)).mul(RUN).add(teeth.mul(up)).sub(0.4);
}

/** For sand `inland` metres from the edge of the sea: how wet it is, how deep in water, and the foam. */
export function washedSand(inland: Node<'float'>): {
  wet: Node<'float'>;
  under: Node<'float'>;
  foam: Node<'float'>;
} {
  const reach = runUp(positionWorld.x).toVar();
  const under = smoothstep(-0.15, 0.1, reach.sub(inland)).toVar();
  const lace = texture(hollows(), positionWorld.xz.div(3.1)).r;
  const fine = texture(hollows(), positionWorld.xz.div(1.07)).r;
  const behind = reach.sub(inland);
  const edge = smoothstep(0, 0.12, behind).mul(smoothstep(0.1, 0.9, behind).oneMinus());
  // Behind its edge the foam is torn into lace.
  const torn = smoothstep(0.5, 0.62, lace.mul(0.6).add(fine.mul(0.4)))
    .mul(smoothstep(0, 0.4, behind))
    .mul(smoothstep(1, 4.5, behind).oneMinus());
  const wander = texture(hollows(), positionWorld.xz.div(27)).r.mul(2.4);
  return {
    wet: smoothstep(WET - 4, WET, inland.add(wander)).oneMinus(),
    under,
    foam: edge.max(torn.mul(0.75)),
  };
}
