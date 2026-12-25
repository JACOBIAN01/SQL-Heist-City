import type { WallFinish } from '@heist/shared';
import type { BankSurface } from './bankMaterials';
import type { SurfaceBatch, Vec3 } from './SurfaceBatch';

/** A piece of wall as whoever stands before it sees it: from `u0` to `u1` along it, `y0` to `y1` up. */
export interface WallPiece {
  readonly u0: number;
  readonly u1: number;
  readonly y0: number;
  readonly y1: number;
}

/** Where a wall stands and which way it looks. `u` is the world's x or z, whichever it runs along. */
export interface WallFace {
  readonly alongX: boolean;
  readonly fixed: number;
  /** +1 or −1: which way along the other axis it faces. */
  readonly side: number;
}

/** A place in front of a wall: along it, up, and out from it (m). */
export const before = (w: WallFace, u: number, y: number, out: number): Vec3 =>
  w.alongX ? [u, y, w.fixed + w.side * out] : [w.fixed + w.side * out, y, u];

const direction = (w: WallFace, u: number, y: number, out: number): Vec3 => {
  const size = Math.hypot(u, y, out) || 1;
  return (w.alongX ? [u, y, w.side * out] : [w.side * out, y, u]).map(
    (v) => v / size,
  ) as unknown as Vec3;
};

/** The cut end of a strip of wood or plaster: how far out, and how far along the wall (m). */
export type Profile = readonly (readonly [out: number, on: number])[];

/** Runs a profile along a wall at height `y`, with its two ends closed. */
export function strip(
  into: SurfaceBatch,
  w: WallFace,
  { u0, u1 }: { u0: number; u1: number },
  y: number,
  profile: Profile,
): void {
  for (let i = 0; i + 1 < profile.length; i++) {
    const [[o0, h0], [o1, h1]] = [
      profile[i] as [number, number],
      profile[i + 1] as [number, number],
    ];
    // Profiles are drawn from the bottom up, so the outside is to the right of the way.
    const n = direction(w, 0, -(o1 - o0), h1 - h0);
    into.quad(
      [
        before(w, u0, y + h0, o0),
        before(w, u1, y + h0, o0),
        before(w, u1, y + h1, o1),
        before(w, u0, y + h1, o1),
      ],
      n,
    );
  }
  const [first] = profile;
  if (!first) return;
  for (const [u, way] of [
    [u0, -1],
    [u1, 1],
  ] as const) {
    const p = (at: readonly [number, number]) => before(w, u, y + at[1], at[0]);
    for (let i = 1; i + 1 < profile.length; i++)
      into.triangle(
        p(first),
        p(profile[i] as [number, number]),
        p(profile[i + 1] as [number, number]),
        direction(w, way, 0, 0),
      );
  }
}

/** A frame of a profile round a field, mitred at its corners. `on` counts from the outside inwards. */
export function frame(into: SurfaceBatch, w: WallFace, r: WallPiece, profile: Profile): void {
  for (let i = 0; i + 1 < profile.length; i++) {
    const [[o0, d0], [o1, d1]] = [
      profile[i] as [number, number],
      profile[i + 1] as [number, number],
    ];
    const at = (d: number, o: number): readonly Vec3[] => [
      before(w, r.u0 + d, r.y0 + d, o),
      before(w, r.u1 - d, r.y0 + d, o),
      before(w, r.u1 - d, r.y1 - d, o),
      before(w, r.u0 + d, r.y1 - d, o),
    ];
    const [outer, inner] = [at(d0, o0), at(d1, o1)];
    const [rise, run] = [o1 - o0, d1 - d0];
    const facing = [
      direction(w, 0, -rise, run),
      direction(w, rise, 0, run),
      direction(w, 0, rise, run),
      direction(w, -rise, 0, run),
    ];
    for (let k = 0; k < 4; k++) {
      const next = (k + 1) % 4;
      into.quad([outer[k], outer[next], inner[next], inner[k]] as Vec3[], facing[k] as Vec3);
    }
  }
}

/** Where everything on a wall sits (m above the floor). */
export const JOINERY = {
  /** Top of the lower part of a wall, and of the rail on it. */
  dado: 0.86,
  rail: 0.93,
  /** Everything stays this close to the wall, so nobody walks through it. */
  deepest: 0.14,
} as const;

const SKIRTING: Profile = [
  [0.022, 0],
  [0.022, 0.12],
  [0.012, 0.15],
  [0, 0.15],
];
const RAIL: Profile = [
  [0, 0],
  [0.018, 0.012],
  [0.034, 0.03],
  [0.034, 0.052],
  [0.02, 0.07],
  [0, 0.07],
];
/** A moulding under the ceiling, from its foot up. */
const CORNICE: Profile = [
  [0, -0.2],
  [0.016, -0.2],
  [0.016, -0.17],
  [0.03, -0.155],
  [0.055, -0.12],
  [0.09, -0.085],
  [0.115, -0.05],
  [0.13, -0.045],
  [0.13, 0],
];
const PANEL: Profile = [
  [0, 0],
  [0.014, 0.006],
  [0.018, 0.02],
  [0.008, 0.036],
  [0, 0.042],
];
const FOOT: Profile = [
  [0.03, 0],
  [0.03, 0.27],
  [0.012, 0.3],
  [0, 0.3],
];
const BRASS_LINE: Profile = [
  [0.012, 0],
  [0.02, 0.004],
  [0.02, 0.018],
  [0, 0.022],
];
/** A flat strip up a steel wall, bolted over the seam of two plates. */
const STEEL_STRIP: Profile = [
  [0.016, 0],
  [0.016, 0.1],
  [0, 0.1],
];
/** About how wide the fields of a panelled wall are (m). */
const FIELD = 0.8;

/** What each finish is made of, from the floor up. */
interface Wall {
  readonly lower: BankSurface;
  readonly upper: BankSurface;
  readonly mouldings: BankSurface;
}
const WALLS: Readonly<Record<WallFinish, Wall>> = {
  plaster: { lower: 'dado', upper: 'plaster', mouldings: 'moulding' },
  panel: { lower: 'panel', upper: 'plaster', mouldings: 'trim' },
  marble: { lower: 'marbleWall', upper: 'marbleWall', mouldings: 'darkMarble' },
  steel: { lower: 'steelWall', upper: 'steelWall', mouldings: 'steel' },
};

/** Lays the plain face of a wall, in its two halves. `floor` is the floor of the storey. */
export function layWall(
  batch: (surface: BankSurface) => SurfaceBatch,
  w: WallFace,
  piece: WallPiece,
  finish: WallFinish,
  floor: number,
): void {
  const { lower, upper } = WALLS[finish];
  const split = floor + JOINERY.dado;
  const halves: [BankSurface, number, number][] = [
    [lower, piece.y0, Math.min(piece.y1, split)],
    [upper, Math.max(piece.y0, split), piece.y1],
  ];
  for (const [surface, y0, y1] of halves)
    if (y1 > y0)
      batch(surface).quad(
        [
          before(w, piece.u0, y0, 0),
          before(w, piece.u1, y0, 0),
          before(w, piece.u1, y1, 0),
          before(w, piece.u0, y1, 0),
        ],
        direction(w, 0, 0, 1),
      );
}

/**
 * Fits what a wall of this finish has on it (63.2): skirting, panels, a rail and a cornice; a dark
 * foot with a line of brass on marble; bolted strips on steel. All of it stays within
 * `JOINERY.deepest` of the wall: the collider is the wall itself.
 */
export function fitWall(
  batch: (surface: BankSurface) => SurfaceBatch,
  w: WallFace,
  piece: WallPiece,
  finish: WallFinish,
  floor: number,
  ceiling: number,
): void {
  const { lower, mouldings } = WALLS[finish];
  const width = piece.u1 - piece.u0;
  if (width < 0.03) return;
  const standing = piece.y0 < floor + 0.02;
  const reaches = piece.y1 > ceiling - 0.02;
  if (reaches && finish !== 'steel') strip(batch('moulding'), w, piece, ceiling, CORNICE);
  if (finish === 'marble') {
    if (!standing) return;
    strip(batch('darkMarble'), w, piece, floor, FOOT);
    strip(batch('brass'), w, piece, floor + 0.3, BRASS_LINE);
    return;
  }
  if (finish === 'steel') {
    if (standing) strip(batch('steel'), w, piece, floor, STEEL_STRIP);
    if (reaches) strip(batch('steel'), w, piece, ceiling - 0.1, STEEL_STRIP);
    return;
  }
  if (!standing || piece.y1 < floor + JOINERY.rail) return;
  strip(batch(mouldings), w, piece, floor, SKIRTING);
  strip(batch(mouldings), w, piece, floor + JOINERY.dado, RAIL);
  if (width < 0.35) return;
  const fields = Math.max(1, Math.round(width / FIELD));
  const pitch = width / fields;
  for (let i = 0; i < fields; i++)
    frame(
      batch(lower),
      w,
      {
        u0: piece.u0 + i * pitch + 0.06,
        u1: piece.u0 + (i + 1) * pitch - 0.06,
        y0: floor + 0.23,
        y1: floor + JOINERY.dado - 0.08,
      },
      PANEL,
    );
}
