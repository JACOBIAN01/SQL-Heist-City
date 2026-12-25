import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  float,
  mix,
  positionLocal,
  screenCoordinate,
  step,
  texture,
  varying,
  vec4,
} from 'three/tsl';
import type { NightGlow } from '../../../render/bakedColourMaterial';
import { obeyBlackout } from '../../../render/blackout';
import { hollows, letItRain } from '../../../render/wetGround';

/**
 * Painted iron, wood, plastic and glass of everything that stands on a pavement.
 * Pattern: Flyweight — Why: twenty kinds of things are one program for the graphics chip; what a
 * piece is made of is told by its corners.
 */
export function createFurnitureMaterial(nightGlow: NightGlow): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ name: 'street-furniture' });
  const paint = varying(attribute<'vec3'>('color', 'vec3'));
  const what = varying(attribute<'vec2'>('aWhat', 'vec2'));
  const glass = step(1.5, what.y).toVar();
  const metal = what.y.min(1).mul(glass.oneMinus()).toVar();
  // Years of weather: blotches, and dirt that splashes up from the ground.
  const p = positionLocal;
  const spots = texture(hollows(), p.xy.add(p.zx).mul(0.31)).r;
  const fine = texture(hollows(), p.xz.add(p.yy).mul(1.7)).r;
  const worn = spots.mul(0.3).add(fine.mul(0.16)).add(0.77);
  const splashed = mix(float(0.72), float(1), p.y.div(0.45).clamp(0, 1));
  material.colorNode = vec4(paint.mul(mix(worn.mul(splashed), float(1), glass)), 1);
  material.roughnessNode = mix(
    mix(float(0.72), float(0.36), metal).add(fine.sub(0.5).mul(0.22)),
    float(0.05),
    glass,
  );
  material.metalnessNode = metal.mul(0.75);
  material.emissiveNode = paint.mul(what.x).mul(nightGlow.mul(2.4).add(0.12));
  // Two of three dots of a pane are left out: see-through without sorting or a second draw call.
  const at = screenCoordinate.floor();
  material.maskNode = glass.lessThan(0.5).or(at.x.add(at.y.mul(2)).mod(3).lessThan(0.5));
  return letItRain(obeyBlackout(material));
}
