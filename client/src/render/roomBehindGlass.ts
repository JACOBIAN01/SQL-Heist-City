import type { Node } from 'three/webgpu';
import { Fn, cameraPosition, float, normalWorldGeometry, positionWorld, vec3 } from 'three/tsl';

/** Where a look through a window ends in the room behind it. */
export interface RoomHit {
  /** Sideways and up from the middle of the window (m), and into the room (m). */
  readonly at: Node<'vec3'>;
  /** The look itself, in the same three directions (of length 1). */
  readonly look: Node<'vec3'>;
}

/** The way that is right along a wall, seen from the street. */
export const alongWall = (): Node<'vec3'> =>
  vec3(normalWorldGeometry.z, 0, normalWorldGeometry.x.negate());

/**
 * Follows the look through a pane into a box-shaped room and says which spot of its walls, floor
 * or ceiling it meets, so a flat pane shows a room with depth that moves as you walk past.
 * Why: a room of real walls behind each of some 20 000 windows is far too much to draw.
 */
export function lookIntoRoom(
  /** Where on the pane, sideways and up from its middle (m). */
  pane: Node<'vec2'>,
  size: {
    readonly width: number | Node<'float'>;
    readonly height: number;
    readonly depth: number;
  },
): RoomHit {
  const look = Fn(() => {
    const d = positionWorld.sub(cameraPosition).normalize();
    return vec3(
      d.dot(alongWall()),
      d.y,
      // Never quite along the wall, where the room would have no end.
      d.dot(normalWorldGeometry).negate().max(0.02),
    );
  })().toVar();
  const at = Fn(() => {
    const steep = look.xy.abs().max(0.0001).toVar();
    const half = vec3(
      (typeof size.width === 'number' ? float(size.width) : size.width).div(2),
      size.height / 2,
      size.depth,
    );
    const walls = half.xy.sub(pane.mul(look.xy.sign())).max(0).div(steep);
    const far = walls.x.min(walls.y).min(half.z.div(look.z));
    return vec3(pane, 0).add(look.mul(far));
  })().toVar();
  return { at, look };
}

/** A number between 0 and 1 that is always the same for the same place. */
export const chanceAt = (place: Node<'vec3'>, salt: number): Node<'float'> => {
  const p = place
    .mul(vec3(0.1031, 0.11369, 0.13787))
    .add(float(salt).mul(0.317))
    .fract();
  const q = p.add(p.dot(p.yzx.add(19.19)));
  return q.x.add(q.y).mul(q.z).fract();
};
