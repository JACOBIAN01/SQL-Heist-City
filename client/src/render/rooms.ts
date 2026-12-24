import { Color, Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import { Fn, float, mix, positionWorld, smoothstep, uniform } from 'three/tsl';
import { powerLeft } from './blackout';

/** A building you can walk into: its outside walls, and its roof (m). */
export interface Room {
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
  readonly height: number;
}

/** From this far behind the outside of a wall it is indoors: the outer half of the wall is not. */
const WALL = { from: 0.12, to: 0.32 };

/** The room nearest to you. The insides of banks are only drawn close by, so no other matters. */
const walls = uniform(new Vector4());
const roof = uniform(0);

/** The light in the rooms, by where it comes from: lamps above, walls around, the floor below. */
const CEILING = new Color(1.3, 1.22, 1.08);
const WALLS = new Color(0.72, 0.68, 0.6);
const FLOOR = new Color(0.42, 0.38, 0.33);
/** How strong it is. Rooms look the same at any hour, however wide the eye is open (setExposure). */
const strength = uniform(1);

/** Finds the room nearest to a place, for everything lit by it. Call it as the camera moves. */
export function lightRoomNear(rooms: readonly Room[], x: number, z: number): void {
  let least = Infinity;
  for (const r of rooms) {
    const away = Math.hypot(
      Math.max(r.minX - x, 0, x - r.maxX),
      Math.max(r.minZ - z, 0, z - r.maxZ),
    );
    if (away >= least) continue;
    least = away;
    walls.value.set(r.minX, r.minZ, r.maxX, r.maxZ);
    roof.value = r.height;
  }
}

/** The room last found: its walls and its roof. */
export const litRoom = { walls: walls.value, height: () => roof.value };

export function setRoomExposure(exposure: number): void {
  strength.value = 1 / exposure;
}

/** 1 for a place in a room, 0 under the sky. */
export const indoorsAt = Fn(([at]: [Node<'vec3'>]) => {
  const { x, y, z } = at;
  const deep = x
    .sub(walls.x)
    .min(walls.z.sub(x))
    .min(z.sub(walls.y).min(walls.w.sub(z)));
  return smoothstep(WALL.from, WALL.to, deep).mul(y.lessThan(roof).select(float(1), float(0)));
});

/** The same for the dot being drawn. */
export const indoors = () => indoorsAt(positionWorld);

/** A room's light from a direction, blurred like {@link skyRadiance}. Goes out with the power. */
export const roomRadiance = Fn(([dir, blur]: [Node<'vec3'>, Node<'float'>]) => {
  const edge = mix(float(0.25), float(1), blur);
  const up = smoothstep(0, edge, dir.y);
  const down = smoothstep(0, edge, dir.y.negate());
  const [ceiling, sides, floor] = [uniform(CEILING), uniform(WALLS), uniform(FLOOR)];
  return mix(mix(sides, ceiling, up), floor, down)
    .mul(strength)
    .mul(powerLeft);
});
