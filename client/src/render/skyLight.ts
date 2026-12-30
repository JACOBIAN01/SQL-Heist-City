import { Color, Vector3, type Scene } from 'three';
import type { Node } from 'three/webgpu';
import { indoors, roomLight, roomMirror } from './rooms';
import { Fn, If, float, mix, smoothstep, uniform, vec3 } from 'three/tsl';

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
  // Never below the edge where a mirror starts to see the ground: that would be a dark line.
  mix(
    SKY.horizon,
    skyRadiance(vec3(dir.x, dir.y.max(0.03), dir.z), float(0)),
    smoothstep(0, 0.03, dir.y),
  ),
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
  /** What stands before the sky in a sharp mirror: the clouds. */
  sky?(colour: Node<'vec3'>, direction: Node<'vec3'>): Node<'vec3'>;
}

/** Rougher than this a surface shows the sky too soft to tell a cloud in it. */
const SHARP = 0.4;

/** Whether a node is the plain number 1, also with Three.js's wrapping still round it. */
export function isOne(node: unknown): boolean {
  const { value, node: inner } = node as { value?: unknown; node?: unknown };
  return value === 1 || (inner !== undefined && inner !== null && isOne(inner));
}

/**
 * The scene's environment: gives every material the sky, or indoors the room, as its light and
 * its reflection, and what is `around` it on the screen.
 */
export const skyEnvironment = (around?: Around) => {
  // Why one node for both questions a material asks (see below): the shader then works it out once.
  const light = around?.light().toVar();
  return Fn((_inputs: unknown, builder: unknown) => {
    const { context } = builder as EnvironmentBuilder;
    const direction = vec3(context.getUV(null, builder)).toVar();
    const level = context.getTextureLevel(null);
    const blur = float(level).toVar();
    // Why: a material asks twice, for its mirror and for the soft light from all sides. The second
    // never mirrors anything, and leaving that out saves two loops in every shader.
    const mirrors = !isOne(level);
    const clear = skyRadiance(direction, blur).toVar();
    if (mirrors && around?.sky) {
      const clouded = around.sky(clear, direction);
      If(blur.lessThan(SHARP).and(direction.y.greaterThan(0)), () => {
        clear.assign(mix(clouded, clear, blur.div(SHARP)));
      });
    }
    const sky = clear.mul(SKY.strength);
    const open = sky.toVar();
    const inside = indoors().toVar();
    If(inside.greaterThan(0), () => {
      const room = mirrors ? roomMirror(direction, blur) : roomLight(direction);
      open.assign(mix(open, room, inside));
    });
    if (!around || !light) return open;
    // Kept here, before the mirror's branch: what is first worked out inside a branch (the motion of
    // this dot, which the upscaler needs too) would be missing for all who do not take it.
    const lit = open.mul(light.a).add(light.rgb.mul(blur)).toVar();
    if (!mirrors) return lit;
    const seen = around.mirror(direction, blur).toVar();
    return mix(lit, seen.rgb, seen.a);
  })();
};
