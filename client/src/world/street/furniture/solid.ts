import {
  BoxGeometry,
  BufferAttribute,
  Color,
  CylinderGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  TorusGeometry,
  Vector2,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type At = readonly [x: number, y: number, z: number];

/** What a piece is made of. */
export interface Stuff {
  /** Turned about x, y and z before it is put in place (rad). */
  readonly turn?: At;
  /** Shines at night, this strongly. */
  readonly glow?: number;
  /** 0 paint and wood, 1 bare metal, {@link GLASS}. */
  readonly metal?: number;
}
export const GLASS = 2;

/** Puts one colour and material on a shape, so that many can be merged into a single one. */
export function solid(
  g: BufferGeometry,
  colour: number,
  at: At,
  stuff: Stuff = {},
): BufferGeometry {
  const { turn, glow = 0, metal = 0 } = stuff;
  // Rounded boxes have no index; what is merged must be alike.
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  if (turn) out.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]);
  out.translate(...at);
  const n = out.getAttribute('position').count;
  const c = new Color(colour);
  const paint = new Float32Array(n * 3);
  const what = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    c.toArray(paint, i * 3);
    what[i * 2] = glow;
    what[i * 2 + 1] = metal;
  }
  out.setAttribute('color', new BufferAttribute(paint, 3));
  out.setAttribute('aWhat', new BufferAttribute(what, 2));
  return out;
}

export const box = (w: number, h: number, d: number, colour: number, at: At, stuff?: Stuff) =>
  solid(new BoxGeometry(w, h, d), colour, at, stuff);

/** A box with round edges: sheet metal and plastic have no sharp ones. */
export const soft = (
  w: number,
  h: number,
  d: number,
  r: number,
  colour: number,
  at: At,
  stuff?: Stuff,
) => solid(new RoundedBoxGeometry(w, h, d, 1, r), colour, at, stuff);

export const tube = (
  r: number,
  high: number,
  colour: number,
  at: At,
  stuff?: Stuff,
  sides = 10,
  top = r,
) => solid(new CylinderGeometry(top, r, high, sides), colour, at, stuff);

export const ring = (r: number, thick: number, colour: number, at: At, stuff?: Stuff, sides = 18) =>
  solid(new TorusGeometry(r, thick, 6, sides), colour, at, stuff);

/** Turned on a lathe: pairs of radius and height, from the foot up. */
export const lathe = (
  outline: readonly (readonly [r: number, y: number])[],
  colour: number,
  at: At = [0, 0, 0],
  stuff?: Stuff,
  sides = 14,
) =>
  solid(
    new LatheGeometry(
      outline.map((p) => new Vector2(...p)),
      sides,
    ),
    colour,
    at,
    stuff,
  );

export const ball = (r: number, colour: number, at: At, detail = 1, stuff?: Stuff) =>
  solid(new IcosahedronGeometry(r, detail), colour, at, stuff);
