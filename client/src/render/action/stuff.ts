import type { MarkKind } from './Marks';

/** What things in the street are made of, as far as a bullet can tell. */
export type Stuff = 'brick' | 'stone' | 'plaster' | 'metal' | 'wood' | 'glass' | 'tar' | 'earth';

export interface Breaks {
  /** The dust it gives off, and how much. */
  readonly dust?: { readonly colour: number; readonly much: number };
  readonly sparks: number;
  /** What flies off: how many, their colour, and how many times longer than thick. */
  readonly chips?: { readonly count: number; readonly colour: number; readonly long: number };
  /** The hole it leaves: its half width (m) and the colour of what is under the skin. */
  readonly mark?: { readonly kind: MarkKind; readonly size: number; readonly fresh: number };
}

/** How each of them takes a bullet (62.3). */
export const STUFF: Readonly<Record<Stuff, Breaks>> = {
  brick: {
    dust: { colour: 0xb07a62, much: 3 },
    sparks: 2,
    chips: { count: 5, colour: 0x9c5a42, long: 1.3 },
    mark: { kind: 'crater', size: 0.085, fresh: 0xb87a5e },
  },
  stone: {
    dust: { colour: 0xc2bdb2, much: 3 },
    sparks: 3,
    chips: { count: 5, colour: 0xa9a59b, long: 1.2 },
    mark: { kind: 'crater', size: 0.08, fresh: 0xd4d0c6 },
  },
  plaster: {
    dust: { colour: 0xe6e2d8, much: 4 },
    sparks: 0,
    chips: { count: 4, colour: 0xe2ddd0, long: 1 },
    mark: { kind: 'crater', size: 0.1, fresh: 0xece7dc },
  },
  metal: {
    sparks: 11,
    mark: { kind: 'metal', size: 0.055, fresh: 0xd0d3d6 },
  },
  wood: {
    dust: { colour: 0xb99a72, much: 1 },
    sparks: 0,
    chips: { count: 7, colour: 0xc79a62, long: 5 },
    mark: { kind: 'wood', size: 0.08, fresh: 0xd8ae76 },
  },
  glass: {
    sparks: 0,
    mark: { kind: 'glass', size: 0.27, fresh: 0xf0f6f4 },
  },
  tar: {
    dust: { colour: 0x8d8a84, much: 2 },
    sparks: 4,
    chips: { count: 4, colour: 0x3a3a3a, long: 1.1 },
    mark: { kind: 'crater', size: 0.055, fresh: 0x6d6b67 },
  },
  earth: {
    dust: { colour: 0x7a6449, much: 4 },
    sparks: 0,
    chips: { count: 6, colour: 0x4a3a28, long: 1 },
  },
};
