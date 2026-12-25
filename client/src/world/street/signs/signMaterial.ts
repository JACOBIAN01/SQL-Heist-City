import { MeshStandardNodeMaterial, type UniformNode } from 'three/webgpu';
import { attribute, float, mix, step, texture, uv, varying, vec3, vec4 } from 'three/tsl';
import { obeyBlackout } from '../../../render/blackout';
import { letItRain } from '../../../render/wetGround';
import { drawSignSheet, plateCell } from './signSheet';
import { AMBER_ENDS, CYCLE, GREEN_ENDS } from './signals';

/** What a corner of a post belongs to. */
export const enum Part {
  Plain = 0,
  Red = 1,
  Amber = 2,
  Green = 3,
  /** The little window for people on foot. */
  Foot = 4,
  /** The plate with the picture of this very post. */
  Plate = 5,
}

/**
 * Posts with signs and signals. Which lamp is lit is worked out per dot from the match clock, so
 * nothing has to be told to 144 signals.
 */
export function createSignMaterial(
  clock: UniformNode<'float', number>,
  nightGlow: UniformNode<'float', number>,
): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ name: 'signs', roughness: 0.5, metalness: 0.25 });
  const sheet = drawSignSheet();
  const paint = varying(attribute<'vec3'>('color', 'vec3'));
  const part = varying(attribute<'float'>('aPart', 'float'));
  const phase = varying(attribute<'float'>('aPhase', 'float'));
  const cell = varying(attribute<'vec4'>('aCell', 'vec4'));
  const is = (p: Part) => step(part.sub(p).abs(), float(0.4));
  const t = clock.add(phase).mod(CYCLE).toVar();
  const green = step(t, float(GREEN_ENDS)).toVar();
  const amber = step(t, float(AMBER_ENDS)).sub(green).toVar();
  const red = float(1).sub(green).sub(amber);
  const isPlate = is(Part.Plate).toVar();
  const isFoot = is(Part.Foot).toVar();
  const picture = texture(sheet, cell.xy.add(uv().mul(cell.zw))).rgb;
  const [walk, hand] = [plateCell('walk'), plateCell('hand')].map(
    (c) => texture(sheet, vec4(...c).xy.add(uv().mul(vec4(...c).zw))).r,
  ) as [ReturnType<typeof float>, ReturnType<typeof float>];
  const lamps = isFoot.add(is(Part.Red)).add(is(Part.Amber)).add(is(Part.Green)).toVar();
  material.colorNode = vec4(
    mix(paint.mul(lamps.mul(-0.85).add(1)), picture, isPlate).mul(isFoot.mul(-0.9).add(1)),
    1,
  );
  // The hand flashes while the pause runs.
  const flash = step(t.mul(2).fract(), float(0.5)).mul(amber);
  const people = vec3(0.95, 0.97, 1)
    .mul(walk.mul(green))
    .add(vec3(1, 0.32, 0.06).mul(hand.mul(red.add(flash))));
  const bright = nightGlow.mul(2.2).add(1.5);
  material.emissiveNode = vec3(1, 0.04, 0.02)
    .mul(is(Part.Red).mul(red))
    .add(vec3(1, 0.48, 0.03).mul(is(Part.Amber).mul(amber)))
    .add(vec3(0.05, 1, 0.42).mul(is(Part.Green).mul(green)))
    .add(people.mul(isFoot).mul(0.7))
    .mul(bright)
    // Plates throw headlights back.
    .add(picture.mul(isPlate).mul(nightGlow).mul(0.12));
  material.roughnessNode = mix(float(0.5), float(0.35), isPlate);
  return letItRain(obeyBlackout(material), 0.4);
}
