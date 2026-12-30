import type { Texture } from 'three';
import type { Node, TextureNode } from 'three/webgpu';
import {
  Break,
  Fn,
  If,
  Loop,
  cameraProjectionMatrix,
  cameraViewMatrix,
  float,
  interleavedGradientNoise,
  metalness,
  mix,
  normalViewGeometry,
  positionView,
  positionViewDirection,
  screenCoordinate,
  texture,
  vec2,
  vec4,
} from 'three/tsl';

/** Places looked at along a mirrored ray, and how often the one that hit is narrowed down. */
const STEPS = 12;
const REFINES = 4;
/** How far a surface mirrors what is on the screen (m). Farther off it mirrors the sky. */
const REACH = 45;
/** Behind something by more than this share of the step, the ray has passed behind it, not hit it. */
const THICKNESS = 1.2;
/** Rougher than this a surface mirrors nothing you could make out. */
export const ROUGHEST = 0.5;
/** The same for stone, paint and the like seen from the front: they throw back a twentieth of the light. */
export const ROUGHEST_FACED = 0.3;
/** How far from the front that is: the cosine of the angle where it starts and where it is reached. */
const FACED = { from: 0.45, to: 0.65 } as const;

/** The last finished frame, small: its colours, and how far away each dot is (m). */
export interface Seen {
  readonly colour: Texture;
  readonly distance: Texture;
}

/**
 * What a smooth surface mirrors of the street around it (54.4): follows the mirrored ray over the
 * last frame until it goes behind something, and takes the colour there. rgb, and in a how sure it
 * is; where it found nothing, the sky is the reflection.
 * Why in the material: only the few dots that shine pay for it, and what shines need not be kept
 * for a pass of its own.
 */
export const mirrored = (seen: Seen, motion: Node<'vec2'>) =>
  Fn(([direction, blur]: [Node<'vec3'>, Node<'float'>]) => {
    const found = vec4(0).toVar();
    // Why: following the ray is the dearest thing a wall does, and most walls are seen from the front.
    const faced = normalViewGeometry
      .dot(positionViewDirection)
      .smoothstep(FACED.from, FACED.to)
      .mul(metalness.oneMinus());
    const roughest = mix(ROUGHEST, ROUGHEST_FACED, faced).toVar();
    If(blur.lessThan(roughest), () => {
      const from = positionView;
      const ray = cameraViewMatrix.mul(vec4(direction, 0)).xyz.normalize().toVar();
      const colourAt = texture(seen.colour) as unknown as TextureNode<'vec4'>;
      const distanceAt = texture(seen.distance);
      /** Where a place on the ray was on the last frame's picture. */
      const onScreen = (along: Node<'float'>) => {
        const p = from.add(ray.mul(along));
        const clip = cameraProjectionMatrix.mul(vec4(p, 1));
        return clip.xy.div(clip.w).mul(vec2(0.5, -0.5)).add(0.5).sub(motion);
      };
      /** How far behind what is seen there the ray is (m). */
      const behind = (along: Node<'float'>) =>
        from.z
          .add(ray.z.mul(along))
          .negate()
          .sub(distanceAt.sample(onScreen(along)).level(float(0)).r);
      // Not back into the camera: there is nothing on the picture there.
      const longest = ray.z
        .greaterThan(0)
        .select(from.z.negate().div(ray.z).mul(0.9), float(REACH))
        .min(REACH);
      const noise = interleavedGradientNoise(screenCoordinate.xy).toVar();
      const near = float(0).toVar();
      const far = float(0).toVar();
      const hit = float(0).toVar();
      Loop(STEPS, ({ i }) => {
        near.assign(far);
        const share = noise.mul(0.9).add(0.1).add(float(i)).div(STEPS).toVar();
        far.assign(share.mul(share).mul(longest));
        const depth = behind(far).toVar();
        const thick = far.sub(near).mul(THICKNESS).add(0.15);
        If(depth.greaterThan(0.02).and(depth.lessThan(thick)), () => {
          hit.assign(1);
          Break();
        });
      });
      If(hit.greaterThan(0.5), () => {
        Loop(REFINES, () => {
          const middle = near.add(far).mul(0.5).toVar();
          const past = behind(middle).greaterThan(0);
          near.assign(past.select(near, middle));
          far.assign(past.select(middle, far));
        });
        const at = onScreen(far).toVar();
        // Fades at the picture's edge, with roughness, and near the end of its reach.
        const edge = at.x.min(at.y).min(at.x.oneMinus()).min(at.y.oneMinus());
        const sure = edge
          .smoothstep(0, 0.08)
          .mul(blur.smoothstep(roughest.mul(0.5), roughest).oneMinus())
          .mul(far.div(longest).smoothstep(0.7, 1).oneMinus());
        found.assign(vec4(colourAt.sample(at).level(float(0)).rgb, sure));
      });
    });
    return found;
  });
