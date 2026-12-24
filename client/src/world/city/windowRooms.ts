import type { DataArrayTexture } from 'three';
import type { Node, UniformNode } from 'three/webgpu';
import {
  If,
  Fn,
  positionWorld,
  smoothstep,
  texture as sample,
  time,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { alongWall, chanceAt, lookIntoRoom } from '../../render/roomBehindGlass';

/** One picture of a room covers this much wall in the kit (m). */
const ROOM = { width: 2.85, height: 2.78, depth: 3.6 } as const;
/** The far wall is drawn this much smaller in the picture than the window side. */
const SHRINKS = 0.709;

/** Share of the rooms with a light on, hour by hour: people come home, and go to bed. */
const AWAKE: readonly (readonly [hour: number, share: number])[] = [
  [0, 0.3],
  [2, 0.14],
  [5, 0.12],
  [7, 0.4],
  [9, 0.3],
  [16, 0.35],
  [19, 0.72],
  [22, 0.6],
  [24, 0.3],
];

export function roomsAwake(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const i = AWAKE.findIndex(([at]) => at > h);
  const [h0, s0] = AWAKE[i - 1] ?? [0, 0];
  const [h1, s1] = AWAKE[i] ?? [24, 0];
  return s0 + ((s1 - s0) * (h - h0)) / (h1 - h0);
}

/** The layers of the texture array that hold a room. */
export interface RoomLayers {
  readonly lit: readonly number[];
  readonly dark: number;
}

/**
 * What you see through a window: a room with depth, its light on or off, warm or cool or blue from
 * a television, with blinds or curtains, and now and then somebody at the window. Returns the
 * room's own colour, and in `w` how much of it shines by itself.
 */
export function windowRoom(
  layers: DataArrayTexture,
  rooms: RoomLayers,
  awake: UniformNode<'float', number>,
  /** How fast the texture runs over the screen. Asked for outside any branch: WebGPU insists. */
  steps: { readonly x: Node<'vec2'>; readonly y: Node<'vec2'> },
): Node<'vec4'> {
  return Fn(() => {
    const pane = vec2(uv().x.sub(0.5).mul(ROOM.width), uv().y.oneMinus().sub(0.5).mul(ROOM.height));
    // Every window is known by the place of its middle.
    const middle = positionWorld
      .sub(alongWall().mul(pane.x))
      .sub(vec3(0, pane.y, 0))
      .add(0.37)
      .floor()
      .toVar();
    const { at, look } = lookIntoRoom(pane, ROOM);
    const kind = chanceAt(middle, 1).toVar();
    const taste = chanceAt(middle, 2).toVar();
    const cover = chanceAt(middle, 3).toVar();
    const on = chanceAt(middle, 4).lessThan(awake).toVar();

    // The pictures are drawn in perspective: undo it, so that they fit the walls of the box.
    const scale = at.z.div(ROOM.depth).mul(SHRINKS).add(1).reciprocal();
    const u = at.x.div(ROOM.width).mul(scale);
    const mirrored = kind.mul(7).fract().greaterThan(0.5).select(u, u.negate());
    const v = at.y.div(ROOM.height).mul(scale).negate();
    const picture = kind
      .greaterThan(0.5)
      .select(rooms.lit[0] ?? 0, rooms.lit[1] ?? rooms.lit[0] ?? 0);
    const colour = sample(layers, vec2(mirrored, v).add(0.5))
      .depth(on.select(picture, rooms.dark))
      // The window's own steps, not those of the walls: at a corner of the room the look jumps.
      .grad(steps.x, steps.y)
      .rgb.toVar();

    const warm = vec3(1.25, 0.92, 0.56);
    const cool = vec3(0.82, 0.98, 1.12);
    const lamp = taste
      .lessThan(0.68)
      .select(warm, cool)
      .mul(taste.mul(5).fract().add(0.45))
      .toVar();
    // A television in the dark: blue, and never still.
    const film = time.mul(2.3).add(kind.mul(90)).floor();
    const flicker = film.mul(12.9898).sin().mul(43758.5453).fract().mul(0.5).add(0.35);
    const telly = taste.greaterThan(0.93).toVar();
    const light = telly.select(vec3(0.25, 0.42, 0.9).mul(flicker), lamp).toVar();
    colour.mulAssign(on.select(light, vec3(0.5)));

    // Somebody at the window, a step inside.
    const step = pane.add(look.xy.div(look.z).mul(0.9)).toVar();
    const stands = kind.mul(13).fract().sub(0.5).mul(1.1);
    const sway = time.mul(0.5).add(kind.mul(40)).sin().mul(0.05);
    const x = step.x.sub(stands).sub(sway).toVar();
    const head = vec2(x, step.y.sub(0.34)).length().sub(0.115);
    const body = vec2(x.abs().sub(0.12).max(0), step.y.add(0.6).abs().sub(0.62).max(0))
      .length()
      .sub(0.13);
    const person = smoothstep(0, 0.02, head.min(body)).oneMinus();
    If(on.and(cover.greaterThan(0.5)).and(cover.lessThan(0.6)), () => {
      colour.mulAssign(person.mul(0.93).oneMinus());
    });

    // Blinds pulled some way down, or curtains drawn from the sides: the lamp shines through.
    const down = uv().y;
    const slats = down.mul(46).fract().sub(0.5).abs().mul(0.5).add(0.62);
    const folds = pane.x.mul(34).sin().mul(0.22).add(0.78);
    const cloth = vec3(0.62, 0.55, 0.46).toVar();
    const covered = down.lessThan(cover.mul(2.6)).and(cover.lessThan(0.34)).toVar();
    const drawn = pane.x
      .abs()
      .greaterThan(cover.sub(0.6).mul(2.1))
      .and(cover.greaterThan(0.6))
      .toVar();
    If(covered.or(drawn), () => {
      const through = cloth.mul(covered.select(slats, folds));
      colour.assign(through.mul(on.select(light.mul(0.36), vec3(0.16))));
    });
    return vec4(colour, on.select(1, 0.06));
  })();
}
