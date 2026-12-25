import type { Rect } from '@heist/shared';
import { turnAlong, turnNormal, type Turn } from '../plan';
import {
  WIDEST_ROOM,
  type CityGeometry,
  type GlassLayer,
  type Room,
  type Skin,
} from './CityGeometry';

/** A stretch of wall (m): from the left, seen from the street, and from the ground. */
export interface Area {
  readonly u0: number;
  readonly u1: number;
  readonly v0: number;
  readonly v1: number;
}

/** Which sides of a box are built; the one toward the wall never shows. */
type BoxSide = 'front' | 'left' | 'right' | 'top' | 'bottom' | 'back';
const SHOWN: readonly BoxSide[] = ['front', 'left', 'right', 'top', 'bottom'];
/** Its underside and the reveals of a window are darker than what the sky sees. */
const UNDER = 0.72;

/** Start corner and length of a building side, walking to the right as seen from the street. */
export function sideOf(rect: Rect, turn: Turn): { x: number; z: number; length: number } {
  switch (turn) {
    case 0:
      return { x: rect.minX, z: rect.maxZ, length: rect.maxX - rect.minX };
    case 1:
      return { x: rect.maxX, z: rect.maxZ, length: rect.maxZ - rect.minZ };
    case 2:
      return { x: rect.maxX, z: rect.minZ, length: rect.maxX - rect.minX };
    case 3:
      return { x: rect.minX, z: rect.minZ, length: rect.maxZ - rect.minZ };
  }
}

/**
 * One side of a house to build on. Everything is given in metres along the wall (`u`, to the right
 * as seen from the street), up (`v`) and out of it (`n`).
 * Why: the four sides of every house are built by the same words, whichever way they look.
 */
export class Face {
  readonly length: number;
  private readonly x: number;
  private readonly z: number;
  private readonly ax: number;
  private readonly az: number;
  private readonly nx: number;
  private readonly nz: number;

  constructor(
    readonly out: CityGeometry,
    rect: Rect,
    readonly turn: Turn,
    /** This far in front of the side (m). */
    push = 0,
  ) {
    const { x, z, length } = sideOf(rect, turn);
    const along = turnAlong(turn);
    const normal = turnNormal(turn);
    this.length = length;
    [this.ax, this.az, this.nx, this.nz] = [along.x, along.z, normal.x, normal.z];
    this.x = x + normal.x * push;
    this.z = z + normal.z * push;
  }

  /** A corner at (u, v, n), facing (nu, nv, nn), with its place in the picture. */
  private corner(
    u: number,
    v: number,
    n: number,
    nu: number,
    nv: number,
    nn: number,
    s: number,
    t: number,
    skin: Skin,
    shade: number,
  ): void {
    this.out.vertex(
      this.x + this.ax * u + this.nx * n,
      v,
      this.z + this.az * u + this.nz * n,
      this.ax * nu + this.nx * nn,
      nv,
      this.az * nu + this.nz * nn,
      s,
      t,
      skin,
      shade,
    );
  }

  /** A flat piece of wall, `n` in front of it. The shades are those at its foot and its top. */
  panel(skin: Skin, { u0, u1, v0, v1 }: Area, n = 0, foot = 1, top = 1): void {
    if (u1 - u0 < 0.001 || v1 - v0 < 0.001) return;
    const k = 1 / skin.tile;
    this.corner(u0, v0, n, 0, 0, 1, u0 * k, -v0 * k, skin, foot);
    this.corner(u1, v0, n, 0, 0, 1, u1 * k, -v0 * k, skin, foot);
    this.corner(u1, v1, n, 0, 0, 1, u1 * k, -v1 * k, skin, top);
    this.corner(u0, v1, n, 0, 0, 1, u0 * k, -v1 * k, skin, top);
    this.out.closeQuad();
  }

  /** A pane of glass, `n` in front of the wall, and the room you see through it. */
  pane(layer: GlassLayer, { u0, u1, v0, v1 }: Area, n: number, room: Room): void {
    // The material reads the room from the tint: glass has no colour to give there.
    const skin: Skin = { layer, tile: 1, tint: [room.own, room.taste, room.office ? 1 : 0] };
    const width = Math.min(1, room.width / WIDEST_ROOM);
    const [s0, s1] = [u0 - room.middle, u1 - room.middle];
    const [t0, t1] = [v0 - room.floor, v1 - room.floor];
    this.corner(u0, v0, n, 0, 0, 1, s0, t0, skin, width);
    this.corner(u1, v0, n, 0, 0, 1, s1, t0, skin, width);
    this.corner(u1, v1, n, 0, 0, 1, s1, t1, skin, width);
    this.corner(u0, v1, n, 0, 0, 1, s0, t1, skin, width);
    this.out.closeQuad();
  }

  /** A box standing `from` … `to` in front of the wall. */
  box(
    skin: Skin,
    { u0, u1, v0, v1 }: Area,
    from: number,
    to: number,
    sides: readonly BoxSide[] = SHOWN,
    shade = 1,
  ): void {
    const k = 1 / skin.tile;
    for (const side of sides) {
      switch (side) {
        case 'front':
          this.panel(skin, { u0, u1, v0, v1 }, to, shade, shade);
          continue;
        case 'back':
          this.corner(u1, v0, from, 0, 0, -1, -u1 * k, -v0 * k, skin, shade);
          this.corner(u0, v0, from, 0, 0, -1, -u0 * k, -v0 * k, skin, shade);
          this.corner(u0, v1, from, 0, 0, -1, -u0 * k, -v1 * k, skin, shade);
          this.corner(u1, v1, from, 0, 0, -1, -u1 * k, -v1 * k, skin, shade);
          break;
        case 'left':
          this.corner(u0, v0, from, -1, 0, 0, from * k, -v0 * k, skin, shade);
          this.corner(u0, v0, to, -1, 0, 0, to * k, -v0 * k, skin, shade);
          this.corner(u0, v1, to, -1, 0, 0, to * k, -v1 * k, skin, shade);
          this.corner(u0, v1, from, -1, 0, 0, from * k, -v1 * k, skin, shade);
          break;
        case 'right':
          this.corner(u1, v0, to, 1, 0, 0, -to * k, -v0 * k, skin, shade);
          this.corner(u1, v0, from, 1, 0, 0, -from * k, -v0 * k, skin, shade);
          this.corner(u1, v1, from, 1, 0, 0, -from * k, -v1 * k, skin, shade);
          this.corner(u1, v1, to, 1, 0, 0, -to * k, -v1 * k, skin, shade);
          break;
        case 'top':
          this.corner(u0, v1, to, 0, 1, 0, u0 * k, to * k, skin, shade);
          this.corner(u1, v1, to, 0, 1, 0, u1 * k, to * k, skin, shade);
          this.corner(u1, v1, from, 0, 1, 0, u1 * k, from * k, skin, shade);
          this.corner(u0, v1, from, 0, 1, 0, u0 * k, from * k, skin, shade);
          break;
        case 'bottom':
          this.corner(u0, v0, from, 0, -1, 0, u0 * k, -from * k, skin, shade * UNDER);
          this.corner(u1, v0, from, 0, -1, 0, u1 * k, -from * k, skin, shade * UNDER);
          this.corner(u1, v0, to, 0, -1, 0, u1 * k, -to * k, skin, shade * UNDER);
          this.corner(u0, v0, to, 0, -1, 0, u0 * k, -to * k, skin, shade * UNDER);
          break;
      }
      this.out.closeQuad();
    }
  }

  /** Notes that something reaches `out` metres from the wall at height `v`, for the sun's shadows. */
  ledge(u0: number, u1: number, out: number, v: number): void {
    const [x0, z0] = [this.x + this.ax * u0, this.z + this.az * u0];
    const [x1, z1] = [this.x + this.ax * u1 + this.nx * out, this.z + this.az * u1 + this.nz * out];
    this.out.ledges.push(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), v);
  }

  /** The four sides of a hole in the wall, `deep` metres into it: darker the deeper. */
  reveal(skin: Skin, { u0, u1, v0, v1 }: Area, deep: number): void {
    const k = 1 / skin.tile;
    const d = -deep;
    const at = deep * k;
    this.corner(u0, v0, 0, 1, 0, 0, 0, -v0 * k, skin, 1);
    this.corner(u0, v0, d, 1, 0, 0, at, -v0 * k, skin, UNDER);
    this.corner(u0, v1, d, 1, 0, 0, at, -v1 * k, skin, UNDER);
    this.corner(u0, v1, 0, 1, 0, 0, 0, -v1 * k, skin, 1);
    this.out.closeQuad();
    this.corner(u1, v0, d, -1, 0, 0, at, -v0 * k, skin, UNDER);
    this.corner(u1, v0, 0, -1, 0, 0, 0, -v0 * k, skin, 1);
    this.corner(u1, v1, 0, -1, 0, 0, 0, -v1 * k, skin, 1);
    this.corner(u1, v1, d, -1, 0, 0, at, -v1 * k, skin, UNDER);
    this.out.closeQuad();
    this.corner(u0, v1, d, 0, -1, 0, u0 * k, at, skin, UNDER * 0.8);
    this.corner(u1, v1, d, 0, -1, 0, u1 * k, at, skin, UNDER * 0.8);
    this.corner(u1, v1, 0, 0, -1, 0, u1 * k, 0, skin, UNDER);
    this.corner(u0, v1, 0, 0, -1, 0, u0 * k, 0, skin, UNDER);
    this.out.closeQuad();
    this.corner(u0, v0, 0, 0, 1, 0, u0 * k, 0, skin, 1);
    this.corner(u1, v0, 0, 0, 1, 0, u1 * k, 0, skin, 1);
    this.corner(u1, v0, d, 0, 1, 0, u1 * k, at, skin, UNDER);
    this.corner(u0, v0, d, 0, 1, 0, u0 * k, at, skin, UNDER);
    this.out.closeQuad();
  }

  /**
   * A storey of wall with holes in it, which are given from left to right and do not overlap.
   * `foot` darkens its lower edge, where rain splashes up.
   */
  wall(skin: Skin, { u0, u1, v0, v1 }: Area, holes: readonly Area[], foot = 1): void {
    let at = u0;
    for (const hole of holes) {
      this.panel(skin, { u0: at, u1: hole.u0, v0, v1 }, 0, foot);
      this.panel(skin, { u0: hole.u0, u1: hole.u1, v0, v1: hole.v0 }, 0, foot);
      this.panel(skin, { u0: hole.u0, u1: hole.u1, v0: hole.v1, v1 });
      at = hole.u1;
    }
    this.panel(skin, { u0: at, u1, v0, v1 }, 0, foot);
  }

  /** A bar from one place in front of the wall to another, `thick` metres square. */
  beam(
    skin: Skin,
    [u0, v0, n0]: readonly [number, number, number],
    [u1, v1, n1]: readonly [number, number, number],
    thick: number,
  ): void {
    // Good enough for stairs and struts, which run along the wall: an upright and a level side.
    const h = thick / 2;
    const long = Math.hypot(u1 - u0, v1 - v0) || 1;
    const pu = (-(v1 - v0) / long) * h;
    const pv = ((u1 - u0) / long) * h;
    const at = (end: 0 | 1, up: 1 | -1, out: 1 | -1) =>
      end === 0
        ? ([u0 + pu * up, v0 + pv * up, n0 + h * out] as const)
        : ([u1 + pu * up, v1 + pv * up, n1 + h * out] as const);
    const quad = (
      corners: readonly (readonly [number, number, number])[],
      n: readonly [number, number, number],
    ) => {
      for (const c of corners)
        this.corner(c[0], c[1], c[2], n[0], n[1], n[2], c[0], -c[1], skin, 1);
      this.out.closeQuad();
    };
    quad([at(0, -1, 1), at(1, -1, 1), at(1, 1, 1), at(0, 1, 1)], [0, 0, 1]);
    quad([at(1, -1, -1), at(0, -1, -1), at(0, 1, -1), at(1, 1, -1)], [0, 0, -1]);
    quad([at(0, 1, 1), at(1, 1, 1), at(1, 1, -1), at(0, 1, -1)], [pu / h, pv / h, 0]);
    quad([at(0, -1, -1), at(1, -1, -1), at(1, -1, 1), at(0, -1, 1)], [-pu / h, -pv / h, 0]);
  }
}
