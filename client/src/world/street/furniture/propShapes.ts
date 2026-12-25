import type { BufferGeometry } from 'three';
import { BoxGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { growTree, type TreeKind } from '../../nature/growTree';
import { isTree, type PropKind } from '../planStreet';
import { farSignalGeometry, signalGeometry, signGeometry } from '../signs/signShapes';
import { ball, box, GLASS, lathe, ring, soft, solid, tube } from './solid';

const IRON = 0x1d2124;
const STEEL = 0x8d9498;
const WOOD = 0x7a4f2b;
const PLANK = 0x9b7142;
const CARD = 0xa57c4e;
const RED = 0xa32018;
const QUARTER = Math.PI / 2;

/** Height of a lamp's light (m), and how far it reaches out over the road. */
export const LAMP = { height: 5.2, reach: 1.5 } as const;
/** Where the light of a bus shelter is (m). */
export const SHELTER = { height: 2.45, wide: 3.6, deep: 1.25 } as const;

type Pieces = BufferGeometry[];

function lamp(): Pieces {
  const { height, reach } = LAMP;
  const out = [
    lathe(
      [
        [0.21, 0],
        [0.21, 0.1],
        [0.165, 0.14],
        [0.15, 0.72],
        [0.17, 0.76],
        [0.17, 0.82],
        [0.105, 0.9],
        [0.085, 2.6],
        [0.062, height + 0.1],
        [0, height + 0.14],
      ],
      IRON,
      [0, 0, 0],
      { metal: 0.5 },
      12,
    ),
    // The door to its wires.
    box(0.13, 0.34, 0.02, 0x2b3034, [0, 0.42, 0.155], { metal: 0.5 }),
    soft(0.3, 0.09, 0.74, 0.04, IRON, [0, height + 0.02, reach], { metal: 0.5 }),
    box(0.2, 0.03, 0.52, 0xffd9a0, [0, height - 0.04, reach + 0.04], { glow: 1 }),
  ];
  // The arm bends up and over in short straight pieces.
  const bend = [
    [0, height - 0.55],
    [0.16, height - 0.2],
    [0.5, height],
    [reach - 0.3, height + 0.03],
  ] as const;
  for (let i = 0; i + 1 < bend.length; i++) {
    const [z0, y0] = bend[i] as readonly [number, number];
    const [z1, y1] = bend[i + 1] as readonly [number, number];
    const long = Math.hypot(z1 - z0, y1 - y0) + 0.03;
    out.push(
      tube(
        0.032,
        long,
        IRON,
        [0, (y0 + y1) / 2, (z0 + z1) / 2],
        { turn: [Math.atan2(z1 - z0, y1 - y0), 0, 0], metal: 0.5 },
        8,
      ),
    );
  }
  return out;
}

/** The hole a street tree stands in: earth, and iron round it. */
const grate = (): Pieces => [
  box(1.1, 0.03, 1.1, 0x33261b, [0, 0.01, 0]),
  ...[-0.55, 0.55].flatMap((d) => [
    box(1.16, 0.05, 0.06, IRON, [0, 0.017, d], { metal: 0.5 }),
    box(0.06, 0.05, 1.16, IRON, [d, 0.017, 0], { metal: 0.5 }),
  ]),
];

/** A square tub of cast stone, full of earth. */
const planter = (): Pieces => [
  soft(1.5, 0.52, 1.5, 0.05, 0xa39b8c, [0, 0.27, 0]),
  soft(1.64, 0.1, 1.64, 0.04, 0xb4ac9c, [0, 0.55, 0]),
  box(1.36, 0.04, 1.36, 0x35281c, [0, 0.59, 0]),
];

function bench(): Pieces {
  const out: Pieces = [];
  for (let i = 0; i < 4; i++)
    out.push(soft(1.75, 0.04, 0.095, 0.012, WOOD, [0, 0.61, -0.17 + i * 0.115]));
  for (let i = 0; i < 3; i++)
    out.push(
      soft(1.75, 0.095, 0.035, 0.012, WOOD, [0, 0.76 + i * 0.13, 0.255 + i * 0.03], {
        turn: [0.22, 0, 0],
      }),
    );
  for (const x of [-0.72, 0, 0.72]) {
    const iron = { metal: 0.5 } as const;
    out.push(
      box(0.05, 0.44, 0.05, IRON, [x, 0.38, -0.16], iron),
      box(0.05, 0.44, 0.05, IRON, [x, 0.38, 0.2], iron),
      box(0.05, 0.05, 0.46, IRON, [x, 0.57, 0.01], iron),
      box(0.05, 0.52, 0.045, IRON, [x, 0.84, 0.3], { ...iron, turn: [0.22, 0, 0] }),
      box(0.12, 0.03, 0.5, IRON, [x, 0.175, 0.02], iron),
    );
    if (x !== 0) out.push(soft(0.055, 0.035, 0.4, 0.012, IRON, [x, 0.84, 0.02], iron));
  }
  return out;
}

function bin(): Pieces {
  const green = 0x1f4433;
  const out = [
    lathe(
      [
        [0.2, 0.15],
        [0.23, 0.18],
        [0.24, 0.9],
      ],
      0x101312,
    ),
    ring(0.285, 0.018, green, [0, 0.26, 0], { turn: [QUARTER, 0, 0] }),
    ring(0.305, 0.022, green, [0, 0.96, 0], { turn: [QUARTER, 0, 0] }),
    // What did not fit any more.
    ball(0.15, 0xc9c4b8, [0.05, 0.93, 0.03], 1),
    ball(0.1, 0xb23a2c, [-0.1, 0.95, -0.04], 1),
    tube(0.04, 0.13, 0xe6e2d8, [0.1, 1, -0.09], { turn: [0.4, 0, 0.5] }, 9, 0.05),
  ];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    out.push(
      box(0.035, 0.74, 0.012, green, [Math.sin(a) * 0.295, 0.6, Math.cos(a) * 0.295], {
        turn: [0, a, 0],
      }),
    );
  }
  return out;
}

const hydrant = (): Pieces => [
  lathe(
    [
      [0.19, 0.14],
      [0.19, 0.2],
      [0.13, 0.22],
      [0.125, 0.62],
      [0.165, 0.64],
      [0.165, 0.69],
      [0.14, 0.72],
      [0.11, 0.83],
      [0.05, 0.89],
      [0.045, 0.95],
      [0, 0.96],
    ],
    RED,
    [0, 0, 0],
    { metal: 0.25 },
    18,
  ),
  ...[-1, 1].flatMap((s) => [
    tube(0.062, 0.14, RED, [s * 0.16, 0.52, 0], { turn: [0, 0, QUARTER], metal: 0.25 }, 12),
    tube(0.075, 0.05, STEEL, [s * 0.235, 0.52, 0], { turn: [0, 0, QUARTER], metal: 0.8 }, 6),
  ]),
  tube(0.085, 0.14, RED, [0, 0.45, 0.16], { turn: [QUARTER, 0, 0], metal: 0.25 }, 14),
  tube(0.1, 0.05, STEEL, [0, 0.45, 0.245], { turn: [QUARTER, 0, 0], metal: 0.8 }, 6),
  ...[0, 1, 2, 3, 4, 5].map((i) =>
    tube(
      0.018,
      0.03,
      STEEL,
      [Math.sin(i * 1.047) * 0.165, 0.215, Math.cos(i * 1.047) * 0.165],
      { metal: 0.8 },
      6,
    ),
  ),
];

const bollard = (): Pieces => [
  lathe(
    [
      [0.14, 0.14],
      [0.14, 0.22],
      [0.095, 0.27],
      [0.085, 0.86],
      [0.105, 0.89],
      [0.105, 0.94],
      [0.07, 0.99],
      [0, 1.03],
    ],
    IRON,
    [0, 0, 0],
    { metal: 0.5 },
  ),
  tube(0.095, 0.07, 0xd9a22a, [0, 0.76, 0], {}, 14, 0.093),
];

/** A crate of planks, open at the top or not. */
function crate(w: number, h: number, d: number, x: number, y: number, z: number): Pieces {
  const out: Pieces = [box(w - 0.05, h - 0.02, d - 0.05, 0x4a3420, [x, y + h / 2, z])];
  const rows = Math.max(2, Math.round(h / 0.16));
  const plank = h / rows;
  for (let i = 0; i < rows; i++) {
    const at = y + (i + 0.5) * plank;
    const colour = [PLANK, 0x8b6338, 0xa67c4c][i % 3] ?? PLANK;
    for (const s of [-1, 1])
      out.push(
        box(w, plank - 0.018, 0.022, colour, [x, at, z + (s * d) / 2]),
        box(0.022, plank - 0.018, d, colour, [x + (s * w) / 2, at, z]),
      );
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      out.push(
        box(0.06, h, 0.06, 0x7d5830, [x + sx * (w / 2 - 0.02), y + h / 2, z + sz * (d / 2 - 0.02)]),
      );
  return out;
}

/** A cardboard box, taped shut. */
const carton = (
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  turn = 0,
): Pieces => [
  solid(new BoxGeometry(w, h, d).rotateY(turn), CARD, [x, y + h / 2, z]),
  solid(new BoxGeometry(0.055, 0.004, d + 0.004).rotateY(turn), 0xc7a878, [x, y + h + 0.001, z]),
  solid(new BoxGeometry(0.055, h * 0.3, d + 0.006).rotateY(turn), 0xc7a878, [x, y + h * 0.85, z]),
];

const crates = (): Pieces => [
  ...crate(0.85, 0.72, 0.7, -0.4, 0.15, -0.1),
  ...crate(0.6, 0.5, 0.55, 0.42, 0.15, -0.06),
  ...crate(0.6, 0.45, 0.55, -0.34, 0.88, -0.12),
  ...carton(0.42, 0.32, 0.34, 0.4, 0.65, -0.08, 0.3),
  ...carton(0.3, 0.22, 0.26, 0.9, 0.15, 0.05, -0.4),
];

function stall(): Pieces {
  const out: Pieces = [];
  const iron = { metal: 0.5 } as const;
  for (const x of [-1, 1])
    for (const z of [-0.5, 0.42])
      out.push(tube(0.022, z > 0 ? 2.12 : 2.4, STEEL, [x, z > 0 ? 1.2 : 1.34, z], iron, 8));
  for (let i = 0; i < 5; i++)
    out.push(box(2, 0.03, 0.17, PLANK, [0, 0.72 + i * 0.045, 0.36 - i * 0.18]));
  out.push(box(2.02, 0.5, 0.025, 0x2e5d48, [0, 0.45, 0.45]));
  // Heaps of fruit in boxes that lean toward you.
  const heaps = [0xd9821f, 0x5f9a35, 0xb3261f, 0xd9b52a, 0x7c3560, 0xc96a3a] as const;
  heaps.forEach((colour, k) => {
    const x = -0.78 + (k % 3) * 0.78;
    const [y, z] = k < 3 ? [0.8, 0.22] : [0.92, -0.24];
    out.push(box(0.68, 0.1, 0.4, 0x8b6338, [x, y + 0.02, z], { turn: [0.24, 0, 0] }));
    for (let i = 0; i < 15; i++) {
      const [cx, cz] = [i % 5, Math.floor(i / 5)];
      out.push(
        ball(
          0.062 + ((i * 7) % 5) * 0.003,
          colour,
          [
            x - 0.26 + cx * 0.13,
            y + 0.11 - (cz - 1) * 0.03 + ((i * 3) % 4) * 0.01,
            z - 0.12 + cz * 0.12,
          ],
          1,
        ),
      );
    }
  });
  // Striped cloth, with a fringe.
  for (let i = 0; i < 11; i++) {
    const colour = i % 2 ? 0xe9e4d6 : 0xb3362a;
    const x = -1.05 + i * 0.21;
    out.push(
      box(0.212, 0.02, 1.32, colour, [x, 2.42, 0], { turn: [0.24, 0, 0], glow: 0.05 }),
      box(0.212, 0.17, 0.015, colour, [x, 2.18, 0.645], { glow: 0.05 }),
    );
  }
  out.push(ball(0.06, 0xffd9a0, [0, 2.12, 0.1], 1, { glow: 1.2 }));
  return out;
}

const newsbox = (): Pieces =>
  [0x1f4f8f, 0xa3261c, 0xd3a021].flatMap((colour, i) => {
    const x = (i - 1) * 0.5;
    return [
      soft(0.42, 0.66, 0.4, 0.03, colour, [x, 0.78, 0]),
      soft(0.4, 0.05, 0.44, 0.02, colour, [x, 1.13, 0], { turn: [0.12, 0, 0] }),
      box(0.3, 0.34, 0.012, 0xdedacd, [x, 0.89, 0.2]),
      box(0.26, 0.05, 0.014, 0x23262a, [x, 1.0, 0.202]),
      box(0.12, 0.16, 0.014, 0x6f7478, [x - 0.06, 0.86, 0.202]),
      soft(0.2, 0.03, 0.04, 0.01, STEEL, [x, 0.66, 0.215], { metal: 0.8 }),
      soft(0.07, 0.13, 0.05, 0.01, STEEL, [x + 0.13, 0.62, 0.2], { metal: 0.8 }),
      tube(0.035, 0.32, IRON, [x, 0.31, 0], { metal: 0.5 }, 8),
      box(0.3, 0.02, 0.3, IRON, [x, 0.16, 0], { metal: 0.5 }),
    ];
  });

const meter = (): Pieces => [
  tube(0.032, 1.1, STEEL, [0, 0.7, 0], { metal: 0.7 }, 10),
  tube(0.07, 0.03, STEEL, [0, 0.16, 0], { metal: 0.7 }, 12),
  soft(0.17, 0.25, 0.11, 0.04, 0x3a4247, [0, 1.34, 0], { metal: 0.5 }),
  tube(0.085, 0.112, 0x3a4247, [0, 1.46, 0], { turn: [QUARTER, 0, 0], metal: 0.5 }, 18),
  tube(0.062, 0.12, 0xb9c6bd, [0, 1.46, 0], { turn: [QUARTER, 0, 0], glow: 0.12 }, 16),
  box(0.05, 0.012, 0.122, IRON, [0, 1.33, 0]),
];

const mailbox = (): Pieces => {
  const blue = 0x173f7d;
  return [
    soft(0.56, 0.72, 0.5, 0.02, blue, [0, 0.72, 0], { metal: 0.2 }),
    tube(0.25, 0.56, blue, [0, 1.07, 0], { turn: [0, 0, QUARTER], metal: 0.2 }, 24),
    soft(0.4, 0.05, 0.05, 0.015, STEEL, [0, 1.12, 0.245], { metal: 0.8 }),
    box(0.34, 0.2, 0.01, 0xe9e7e0, [0, 0.78, 0.252]),
    ...[-0.22, 0.22].flatMap((x) =>
      [-0.18, 0.18].map((z) => box(0.05, 0.24, 0.05, blue, [x, 0.26, z], { metal: 0.2 })),
    ),
  ];
};

const cabinet = (): Pieces => [
  soft(0.95, 1.2, 0.4, 0.02, 0x64706a, [0, 0.8, 0], { metal: 0.2 }),
  soft(1.0, 0.06, 0.46, 0.02, 0x59645f, [0, 1.42, 0], { metal: 0.2 }),
  box(1, 0.08, 0.44, 0x8c8b85, [0, 0.18, 0]),
  box(0.012, 1.1, 0.01, 0x2d332f, [0, 0.8, 0.2]),
  ...[-0.24, 0.24].flatMap((x) =>
    [0, 1, 2, 3].map((i) => box(0.3, 0.018, 0.012, 0x3b433f, [x, 1.1 + i * 0.05, 0.201])),
  ),
  soft(0.03, 0.16, 0.03, 0.01, STEEL, [0.07, 0.8, 0.21], { metal: 0.8 }),
  // Somebody's sticker, and the sign that says not to touch.
  box(0.13, 0.13, 0.005, 0xe0b420, [-0.24, 0.85, 0.202]),
  box(0.11, 0.08, 0.005, 0xc9d2d6, [0.27, 0.62, 0.202], { turn: [0, 0, 0.2] }),
];

const bags = (): Pieces => {
  const bag = (r: number, x: number, z: number, lean: number): Pieces => [
    lathe(
      [
        [0, 0],
        [r * 0.8, 0.01],
        [r, r * 0.45],
        [r * 0.86, r * 1.05],
        [r * 0.4, r * 1.5],
        [r * 0.1, r * 1.62],
        [r * 0.2, r * 1.85],
        [0, r * 1.8],
      ],
      0x0d0e10,
      [x, 0.15, z],
      { turn: [lean, lean * 3, lean * 0.6], metal: 0.3 },
      9,
    ),
  ];
  return [
    ...bag(0.3, -0.35, -0.05, 0.1),
    ...bag(0.26, 0.15, -0.1, -0.14),
    ...bag(0.24, -0.1, 0.22, 0.2),
    ...carton(0.5, 0.34, 0.4, 0.68, 0.15, -0.05, 0.25),
    ...carton(0.36, 0.26, 0.3, 0.66, 0.49, -0.02, -0.2),
    // One folded flat, leaning on the rest.
    box(0.62, 0.8, 0.02, CARD, [0.6, 0.52, 0.24], { turn: [-0.24, 0, 0.05] }),
  ];
};

/** A shelter for the bus: glass on three sides, a bench, and a lit poster at the end. Open to the road. */
function shelter(): Pieces {
  const { height, wide, deep } = SHELTER;
  const iron = { metal: 0.5 } as const;
  const [w, back] = [wide / 2, -deep + 0.35];
  const out: Pieces = [
    soft(wide + 0.3, 0.09, deep + 0.35, 0.03, 0x30363a, [0, height + 0.05, back + deep / 2], iron),
    box(wide, 0.02, 0.09, 0xfff1d8, [0, height - 0.01, back + deep / 2], { glow: 1.1 }),
  ];
  for (const x of [-w, -w / 3, w / 3, w])
    out.push(box(0.06, height - 0.12, 0.06, IRON, [x, height / 2 + 0.07, back], iron));
  for (const x of [-w, w])
    out.push(
      box(0.06, height - 0.12, 0.06, IRON, [x, height / 2 + 0.07, back + deep - 0.15], iron),
    );
  for (const i of [-1, 0, 1])
    out.push(
      box((wide * 2) / 6 - 0.06, 1.75, 0.012, 0xa9bcc0, [(i * wide) / 3, 1.35, back], {
        metal: GLASS,
      }),
    );
  out.push(
    box(0.012, 1.75, deep - 0.25, 0xa9bcc0, [-w, 1.35, back + deep / 2 - 0.07], { metal: GLASS }),
    // The poster box.
    soft(0.12, 1.95, deep - 0.18, 0.02, 0x30363a, [w, 1.3, back + deep / 2 - 0.07], iron),
  );
  for (const s of [-1, 1]) {
    const x = w + s * 0.063;
    const z = back + deep / 2 - 0.07;
    out.push(
      box(0.006, 1.72, deep - 0.36, 0x1a3f6b, [x, 1.32, z], { glow: 0.55 }),
      box(0.008, 0.36, deep - 0.5, 0xf2c230, [x, 1.86, z], { glow: 0.7 }),
      box(0.008, 0.5, 0.36, 0xe3532f, [x, 1.2, z - 0.1], { glow: 0.7 }),
      box(0.008, 0.05, deep - 0.55, 0xf3efe3, [x, 0.74, z], { glow: 0.7 }),
      box(0.008, 0.05, deep - 0.7, 0xf3efe3, [x, 0.64, z], { glow: 0.7 }),
    );
  }
  for (let i = 0; i < 3; i++)
    out.push(soft(2.2, 0.035, 0.1, 0.012, WOOD, [-0.35, 0.62, back + 0.2 + i * 0.12]));
  for (const x of [-1.25, 0.55]) out.push(box(0.05, 0.45, 0.3, IRON, [x, 0.38, back + 0.3], iron));
  return out;
}

const ON_THEIR_FEET: ReadonlySet<PropKind> = new Set(['lamp', 'grate', 'planter']);

/**
 * What stands on the sidewalks, from shapes in code: nothing to download, and each kind is one
 * geometry however often it is drawn. +z is toward the road; a bench has its back to it.
 */
const SHAPES: Readonly<Record<Exclude<PropKind, 'signal' | 'sign' | TreeKind>, () => Pieces>> = {
  lamp,
  grate,
  planter,
  bench,
  bin,
  hydrant,
  bollard,
  crates,
  stall,
  newsbox,
  meter,
  mailbox,
  cabinet,
  bags,
  shelter,
};

export function propGeometry(kind: PropKind): BufferGeometry {
  if (kind === 'signal') return signalGeometry();
  if (kind === 'sign') return signGeometry();
  if (isTree(kind)) return growTree(kind, 'near');
  const shape = mergeGeometries(SHAPES[kind]()) as BufferGeometry;
  // Most are measured from the road, a kerb below their feet.
  if (!ON_THEIR_FEET.has(kind)) shape.translate(0, -0.14, 0);
  return shape;
}

/** Another shape for a thing, drawn from this far off (m) on. */
export interface Simpler {
  readonly from: number;
  readonly geometry: BufferGeometry;
}

/** Simpler shapes for what is seen the whole length of a street or over the hills, nearest first. */
export function simplerShapes(kind: PropKind): readonly Simpler[] {
  if (kind === 'signal') return [{ from: 60, geometry: farSignalGeometry() }];
  if (kind === 'lamp') return [{ from: 60, geometry: farLampGeometry() }];
  if (!isTree(kind)) return [];
  return [
    { from: 38, geometry: growTree(kind, 'middle') },
    { from: 120, geometry: growTree(kind, 'far') },
  ];
}

function farLampGeometry(): BufferGeometry {
  const { height, reach } = LAMP;
  return mergeGeometries([
    tube(0.13, height, IRON, [0, height / 2, 0], { metal: 0.5 }, 4, 0.08),
    box(0.06, 0.06, reach, IRON, [0, height - 0.05, reach / 2], { metal: 0.5 }),
    box(0.3, 0.09, 0.74, IRON, [0, height + 0.02, reach], { metal: 0.5 }),
    box(0.2, 0.03, 0.52, 0xffd9a0, [0, height - 0.04, reach + 0.04], { glow: 1 }),
  ]) as BufferGeometry;
}

/** An awning a metre wide, stretched to the shop's width when placed; tinted per shop. */
export function awningGeometry(): BufferGeometry {
  const stripes = Array.from({ length: 16 }, (_, i) => {
    const x = (i + 0.5) / 16 - 0.5;
    const colour = i % 2 ? 0xffffff : 0xb9b9b9;
    return [
      box(1 / 16 + 0.0005, 0.025, 1.18, colour, [x, 2.76, 0.52], { turn: [0.28, 0, 0] }),
      box(1 / 16 + 0.0005, 0.2 + (i % 2) * 0.03, 0.015, colour, [x, 2.5, 1.085]),
    ];
  }).flat();
  return mergeGeometries([
    ...stripes,
    ...[-0.485, 0.485].map((x) =>
      box(0.006, 0.03, 1.05, IRON, [x, 2.55, 0.55], { turn: [0.05, 0, 0], metal: 0.5 }),
    ),
  ]) as BufferGeometry;
}
