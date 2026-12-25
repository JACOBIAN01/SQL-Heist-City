import { DoubleSide } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  float,
  mix,
  normalLocal,
  positionLocal,
  positionWorld,
  smoothstep,
  texture,
  transformNormalToView,
  uv,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { SKY } from '../../render/skyLight';
import { hollows, letItRain } from '../../render/wetGround';
import { swayAt } from '../../render/wind';
import { drawLeafSheet } from './leafSheet';

/**
 * Bark and leaves of every tree there is.
 * Pattern: Flyweight — Why: five kinds of trees in three sizes are one program for the graphics
 * chip and one picture; only shapes and places differ.
 */
export function createTreeMaterial(): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ name: 'trees', side: DoubleSide, metalness: 0 });
  const live = attribute<'vec3'>('aLive', 'vec3');
  const leaf = varying(live.z);
  const paint = varying(attribute<'vec3'>('color', 'vec3'));
  // Three.js has put the tree in its place by now: this is where the dot is in the world.
  material.positionNode = positionLocal.add(swayAt(vec3(positionLocal), live.x, live.y));
  // Not turned round for the back of a leaf: it is lit as part of the whole round crown.
  material.normalNode = varying(transformNormalToView(normalLocal)).normalize();
  const twig = texture(drawLeafSheet(), uv());
  // Bark in long cracks.
  const at = uv();
  const crack = texture(hollows(), vec3(at.x.mul(0.8), at.y.mul(0.13), 0).xy).r;
  const fine = texture(hollows(), vec3(at.x.mul(3), at.y.mul(0.6), 0).xy).r;
  const bark = paint.mul(
    smoothstep(0.25, 0.7, crack.mul(0.6).add(fine.mul(0.4)))
      .mul(0.75)
      .add(0.4),
  );
  const green = twig.rgb.mul(paint);
  material.colorNode = vec4(mix(bark, green, leaf), 1);
  material.maskNode = leaf.lessThan(0.5).or(twig.a.greaterThan(0.38));
  material.roughnessNode = mix(float(0.92), float(0.62), leaf);
  // Sun through the leaves, when you look toward it.
  const look = positionWorld.sub(cameraPosition).normalize();
  const through = look.dot(SKY.sunDirection).max(0).pow(3).mul(0.75).add(0.1);
  material.emissiveNode = green
    .mul(vec3(1.15, 1.25, 0.5))
    .mul(SKY.glow)
    .mul(through)
    .mul(leaf)
    .mul(SKY.night.oneMinus())
    .mul(0.55);
  return letItRain(material, 0.25);
}
