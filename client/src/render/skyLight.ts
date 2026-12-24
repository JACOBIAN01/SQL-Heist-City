import { Color, Vector3, type Scene } from 'three';
import type { Node } from 'three/webgpu';
import { indoors, roomRadiance } from './rooms';
import { Fn, float, mix, smoothstep, uniform, vec3 } from 'three/tsl';

/** Three.js reads these from a scene; its types do not say so. */
export type Lit = Scene & { environmentNode: Node; fogNode: Node };

/** What the sky looks like now. One set for the whole scene: the dome, the light in the shade and what glass mirrors all read it. */
export const SKY = {
  zenith: uniform(new Color()),
  horizon: uniform(new Color()),
  /** What the ground throws back up. */
  ground: uniform(new Color()),
  /** The colour of the light around the sun. */
  glow: uniform(new Color()),
  sunDirection: uniform(new Vector3(0, 1, 0)),
  night: uniform(0),
  /** How strongly the sky lights the scene. */
  strength: uniform(1),
};

/**
 * The sky's light from a direction: as sharp as a mirror shows it at `blur` 0, as soft as a wall
 * gathers it at 1.
 * Why a formula and not a picture of the sky: it needs no extra drawing, and it changes with every
 * minute of the day and every cloud without a step.
 */
export const skyRadiance = Fn(([dir, blur]: [Node<'vec3'>, Node<'float'>]) => {
  const { zenith, horizon, ground, glow, sunDirection, night } = SKY;
  const up = dir.y;
  const sharp = up.clamp(0, 1).pow(0.55);
  const soft = up.mul(0.3).add(0.4);
  const sky = mix(horizon, zenith, mix(sharp, soft, blur));
  // A mirror sees a clean horizon; a wall sees half sky and half street.
  const edge = mix(float(0.03), float(1), blur);
  const light = mix(ground, sky, smoothstep(edge.negate(), edge, up));
  const toSun = dir.dot(sunDirection).max(0);
  const halo = toSun.pow(mix(float(48), float(3), blur)).mul(mix(float(0.6), float(0.25), blur));
  return light.add(glow.mul(halo).mul(night.oneMinus()));
});

/**
 * What stands behind a thing seen in this direction: the sky, and below the horizon (past rooftops
 * at the edge of the city) the haze, not the ground.
 */
export const skyBehind = Fn(([dir]: [Node<'vec3'>]) =>
  mix(SKY.horizon, skyRadiance(dir, float(0)), smoothstep(0, 0.03, dir.y)),
);

/** Where a material asks for the light around it: Three.js passes the direction and the blur in the context. */
interface EnvironmentBuilder {
  readonly context: {
    getUV(node: unknown, builder: unknown): Node<'vec3'>;
    getTextureLevel(node: unknown): Node<'float'>;
  };
}

/** What things close by change about the light of the sky. */
export interface Around {
  /** The light they throw on the dot being drawn (rgb), and the share of the sky they leave it (a). */
  light(): Node<'vec4'>;
  /** What the dot mirrors of them (rgb), and how sure that is (a). */
  mirror(direction: Node<'vec3'>, blur: Node<'float'>): Node<'vec4'>;
}

/**
 * The scene's environment: gives every material the sky, or indoors the room, as its light and
 * its reflection, and what is `around` it on the screen.
 */
export const skyEnvironment = (around?: Around) =>
  Fn((_inputs: unknown, builder: unknown) => {
    const { context } = builder as EnvironmentBuilder;
    const direction = vec3(context.getUV(null, builder)).toVar();
    const blur = float(context.getTextureLevel(null)).toVar();
    const sky = skyRadiance(direction, blur).mul(SKY.strength);
    const light = mix(sky, roomRadiance(direction, blur), indoors());
    if (!around) return light;
    const near = around.light().toVar();
    const lit = light.mul(near.a).add(near.rgb.mul(blur));
    const seen = around.mirror(direction, blur).toVar();
    return mix(lit, seen.rgb, seen.a);
  })();
