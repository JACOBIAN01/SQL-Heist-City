import type { Node, TextureNode } from 'three/webgpu';
import { Fn, exp2, float, ivec2, max, min, textureSize, uv, vec3, vec4 } from 'three/tsl';

/** Half as strong for every 1 more; 0 is the most the filter does without rings round edges. */
const SOFTER = 0.15;
/** The most a neighbour may be taken off, so noise is not blown up. */
const MOST = 0.25 - 1 / 16;

/** Squeezes any brightness into 0 to 1, where the filter works; {@link open} undoes it. */
const squeeze = (c: Node<'vec3'>): Node<'vec3'> =>
  c.div(max(c.r, max(c.g, c.b)).add(1)) as unknown as Node<'vec3'>;
const open = (c: Node<'vec3'>): Node<'vec3'> =>
  c.div(max(float(1).sub(max(c.r, max(c.g, c.b))), 1 / 1024)) as unknown as Node<'vec3'>;

/**
 * The picture with its edges crisp again: what upscaling softened, this takes back.
 * It is AMD's RCAS (FidelityFX Super Resolution 1, MIT), which sharpens each dot only as far as its
 * four neighbours allow, so nothing gets a bright or dark ring.
 * Why not three's SharpenNode: that one expects light from 0 to 1 and draws a picture of its own;
 * here the sun is far brighter than 1, and the next filter can read this one's result directly.
 */
export function sharpened(picture: TextureNode<'vec4'>, softer: Node<'float'> = float(SOFTER)) {
  return Fn(() => {
    const size = textureSize(picture as never) as unknown as Node<'ivec2'>;
    const at = ivec2(uv().mul(size)).toVar();
    const last = size.sub(1);
    const seen = (x: number, y: number): Node<'vec3'> =>
      squeeze(
        max(
          picture.load(max(ivec2(0) as never, min(last as never, at.add(ivec2(x, y)) as never)))
            .rgb,
          vec3(0),
        ) as unknown as Node<'vec3'>,
      ).toVar() as unknown as Node<'vec3'>;
    const here = seen(0, 0);
    const [up, left, right, down] = [seen(0, -1), seen(-1, 0), seen(1, 0), seen(0, 1)];
    const least = min(min(up, left), min(right, down));
    const most = max(max(up, left), max(right, down));
    const room = max(
      min(least, here)
        .div(max(most.mul(4), 1e-4))
        .negate(),
      float(1)
        .sub(max(most, here))
        .div(min(least.mul(4).sub(4), -1e-4)),
    ).toVar();
    // A dot unlike all four neighbours is grain, not an edge: half as much for it.
    const light = (c: Node<'vec3'>) => c.r.add(c.b).mul(0.5).add(c.g);
    const [u, l, r] = [light(up).toVar(), light(left).toVar(), light(right).toVar()];
    const [d, own] = [light(down).toVar(), light(here).toVar()];
    const spread = max(max(max(u, l), max(r, d)), own).sub(min(min(min(u, l), min(r, d)), own));
    const odd = u.add(l).add(r).add(d).mul(0.25).sub(own).abs().div(max(spread, 1e-4));
    const share = max(-MOST, min(max(room.r, max(room.g, room.b)), 0))
      .mul(exp2(softer.negate()))
      .mul(float(1).sub(odd.saturate().mul(0.5)));
    const crisp = up.add(left).add(right).add(down).mul(share).add(here).div(share.mul(4).add(1));
    return vec4(open(crisp as unknown as Node<'vec3'>), 1);
  })() as unknown as Node<'vec4'>;
}
