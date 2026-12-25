import { BufferGeometry, Float32BufferAttribute, type Group } from 'three';
import { SeededRng, type FurniturePieceId } from '@heist/shared';
import type { BankMaterials } from '../bankMaterials';
import type { Profile, WallPiece } from '../joinery';
import type { Outline } from '../metalwork';
import { BOOKS, PAPER } from './bankPrints';
import { Workshop, fluted } from './workshop';

/** How large a piece is where it stands (m), and a number that is its own. */
export interface PieceSize {
  readonly w: number;
  readonly h: number;
  readonly d: number;
  readonly seed: string;
}
type Build = (m: BankMaterials, size: PieceSize) => Group;

const FIELD: Profile = [
  [0, 0],
  [0.008, 0.004],
  [0.011, 0.014],
  [0.004, 0.026],
  [0, 0.03],
];
const DRAWER: Profile = [
  [0, 0],
  [0.012, 0.002],
  [0.014, 0.008],
  [0.014, 0.012],
];

/** A column of marble: a square foot, two rings, a fluted shaft, a head. */
const column: Build = (m, { w, h }) => {
  const s = new Workshop();
  const r = w / 2;
  s.box(m.columnStone, w, 0.09, w);
  s.turned(
    m.columnStone,
    [
      [r * 0.98, 0.09],
      [r, 0.12],
      [r * 0.98, 0.15],
      [r * 0.86, 0.17],
      [r * 0.82, 0.2],
      [r * 0.88, 0.225],
      [r * 0.88, 0.245],
      [r * 0.76, 0.27],
    ],
    0,
    0,
    0,
    48,
  );
  const neck = h - 0.36;
  s.put(fluted(r * 0.74, r * 0.64, neck - 0.27, 20), m.columnStone, 0, 0.27);
  s.turned(
    m.brass,
    [
      [r * 0.66, neck - 0.005],
      [r * 0.72, neck + 0.01],
      [r * 0.66, neck + 0.025],
    ],
    0,
    0,
    0,
    48,
  );
  s.turned(
    m.columnStone,
    [
      [r * 0.64, neck + 0.02],
      [r * 0.64, neck + 0.09],
      [r * 0.72, neck + 0.1],
      [r * 0.76, neck + 0.14],
      [r * 0.92, neck + 0.2],
      [r * 0.95, neck + 0.24],
    ],
    0,
    0,
    0,
    48,
  );
  s.box(m.columnStone, w * 0.98, 0.12, w * 0.98, 0, h - 0.12);
  return s.group;
};

/** A woven rug: a dark edge, a gold line, a field. */
const rug: Build = (m, { w, d }) => {
  const s = new Workshop();
  s.box(m.rugEdge, w, 0.012, d);
  s.box(m.rugGold, w - 0.24, 0.0135, d - 0.24);
  s.box(m.carpetRed, w - 0.3, 0.015, d - 0.3);
  s.box(m.rugGold, w - 0.72, 0.0162, d - 0.72);
  s.box(m.rugEdge, w - 0.76, 0.0175, d - 0.76);
  return s.group;
};

const roundRug: Build = (m, { w, d }) => {
  const s = new Workshop();
  const rings = [
    [0, m.rugEdge],
    [0.14, m.rugGold],
    [0.17, m.carpetRed],
    [0.42, m.rugGold],
    [0.45, m.rugEdge],
  ] as const;
  rings.forEach(([less, material], i) => {
    const r = w / 2 - less;
    const high = 0.012 + i * 0.0014;
    s.turned(
      material,
      [
        [r, 0],
        [r, high],
        [0.001, high],
      ],
      0,
      0,
      0,
      72,
    ).scale.z = (d / 2 - less) / r;
  });
  return s.group;
};

/** Books and files standing in a row, from their picture: their backs look to +z. */
function bookRow(rng: SeededRng, from: number, to: number, deep: number): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const quad = (corners: number[][], n: number[], uvs: number[][]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      position.push(...(corners[k] as number[]));
      normal.push(...n);
      uv.push(...(uvs[k] as number[]));
    }
  };
  let x = from;
  while (x < to - 0.03) {
    const kind = Math.floor(rng.next() * BOOKS);
    const same = 1 + Math.floor(rng.next() * 7);
    const w = kind % 3 === 2 ? 0.062 : 0.026 + rng.next() * 0.026;
    const h = kind % 3 === 2 ? 0.31 : 0.21 + rng.next() * 0.1;
    for (let k = 0; k < same && x + w < to; k++, x += w + 0.0012) {
      const z = deep - 0.012 - rng.next() * 0.02;
      const back = 0.02;
      const [u0, u1] = [kind / BOOKS, (kind + 1) / BOOKS];
      const cover = [u0 + 0.002, 0.95];
      quad(
        [
          [x, 0, z],
          [x + w, 0, z],
          [x + w, h, z],
          [x, h, z],
        ],
        [0, 0, 1],
        [
          [u0, PAPER],
          [u1, PAPER],
          [u1, 1],
          [u0, 1],
        ],
      );
      quad(
        [
          [x, h, z],
          [x + w, h, z],
          [x + w, h, back],
          [x, h, back],
        ],
        [0, 1, 0],
        [
          [u0, 0],
          [u1, 0],
          [u1, PAPER * 0.9],
          [u0, PAPER * 0.9],
        ],
      );
      for (const side of [0, 1]) {
        const at = x + side * w;
        const corners = [
          [at, 0, back],
          [at, 0, z],
          [at, h, z],
          [at, h, back],
        ];
        quad(
          side ? [...corners].reverse() : corners,
          [side ? 1 : -1, 0, 0],
          [cover, cover, cover, cover],
        );
      }
    }
    // Here and there a gap, where one has been taken out.
    if (rng.next() < 0.25) x += 0.04 + rng.next() * 0.12;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}

/** Shelves of walnut full of books and files. */
const shelves: Build = (m, { w, h, d, seed }) => {
  const s = new Workshop();
  const rng = new SeededRng(`shelf:${seed}`);
  const [side, back] = [0.03, -d / 2];
  s.box(m.walnut, w, h - 0.06, 0.015, 0, 0, back + 0.0075);
  s.box(m.walnut, w, 0.1, d, 0, 0, 0);
  s.box(m.walnut, w + 0.03, 0.025, d + 0.02, 0, h - 0.025, 0);
  s.box(m.walnut, w, 0.05, d, 0, h - 0.075, 0);
  const bays = Math.max(1, Math.round(w / 0.85));
  const inner = (w - side * (bays + 1)) / bays;
  for (let i = 0; i <= bays; i++)
    s.box(m.walnut, side, h - 0.17, d, -w / 2 + side / 2 + i * (inner + side), 0.1, 0);
  const rows = 5;
  const pitch = (h - 0.17) / rows;
  for (let row = 0; row < rows; row++) {
    const y = 0.1 + row * pitch;
    if (row) s.box(m.walnut, w - 2 * side, 0.022, d - 0.02, 0, y - 0.022, -0.005);
    for (let i = 0; i < bays; i++) {
      const from = -w / 2 + side + i * (inner + side) + 0.004;
      s.put(bookRow(rng, from, from + inner - 0.008, d - 0.03), m.books, 0, y, back + 0.015);
    }
  }
  return s.group;
};

/** A desk with a chest of drawers at either end. People sit at its back (−z). */
const desk: Build = (m, { w, h, d }) => {
  const s = new Workshop();
  const chest = Math.min(0.5, w * 0.27);
  const high = h - 0.03;
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - chest / 2);
    s.box(m.walnut, chest, high - 0.05, d, x, 0.05);
    s.box(m.darkSteel, chest - 0.04, 0.05, d - 0.04, x, 0);
    // Three drawers, the lowest as high as the two above it.
    const fields: WallPiece[] = [];
    let y = 0.07;
    for (const share of [0.46, 0.27, 0.27]) {
      const own = (high - 0.09) * share;
      fields.push({
        u0: x - chest / 2 + 0.02,
        u1: x + chest / 2 - 0.02,
        y0: y,
        y1: y + own - 0.01,
      });
      const pull = y + own - 0.06;
      s.rod(m.brass, 0.006, 0.12, x, pull, -d / 2 - 0.03).rotation.z = Math.PI / 2;
      for (const end of [-0.05, 0.05])
        s.rod(m.brass, 0.005, 0.03, x + end, pull, -d / 2 - 0.015).rotation.x = Math.PI / 2;
      y += own;
    }
    s.panels(m.walnut, fields, d / 2, DRAWER, -1);
  }
  // What visitors see: a panelled front from end to end.
  const between = w - 2 * chest;
  s.box(m.walnut, between, high * 0.72, 0.022, 0, high * 0.28, d / 2 - 0.05);
  const front = (u0: number, u1: number): WallPiece => ({ u0, u1, y0: 0.12, y1: high - 0.06 });
  s.panels(
    m.walnut,
    [front(-w / 2 + 0.05, -w / 2 + chest - 0.05), front(w / 2 - chest + 0.05, w / 2 - 0.05)],
    d / 2,
    FIELD,
  );
  s.panels(
    m.walnut,
    [{ u0: -between / 2 + 0.06, u1: between / 2 - 0.06, y0: high * 0.34, y1: high - 0.06 }],
    d / 2 - 0.039,
    FIELD,
  );
  s.box(m.walnut, w, 0.03, d, 0, high, 0);
  return s.group;
};

/** A table on one turned leg; `w` and `d` may differ. */
const table: Build = (m, { w, h, d }) => {
  const s = new Workshop();
  const r = w / 2;
  const top: Outline = [
    [r - 0.05, h - 0.05],
    [r - 0.012, h - 0.036],
    [r, h - 0.024],
    [r, h - 0.01],
    [r - 0.01, h],
    [r - 0.09, h],
  ];
  const stretch = d / w;
  const across = (mesh: { scale: { z: number } }) => (mesh.scale.z = stretch);
  across(s.turned(m.walnut, top, 0, 0, 0, 72));
  across(
    s.turned(
      m.leatherGreen,
      [
        [r - 0.09, h],
        [0.001, h],
      ],
      0,
      0,
      0,
      72,
    ),
  );
  const legs = w > 1.7 ? [-w * 0.24, w * 0.24] : [0];
  const wide = Math.min(1, d / 1.2);
  for (const x of legs) {
    s.turned(
      m.walnut,
      [
        [0.3 * wide, 0],
        [0.3 * wide, 0.03],
        [0.26 * wide, 0.05],
        [0.1 * wide, 0.09],
        [0.07 * wide, 0.14],
        [0.095 * wide, 0.24],
        [0.1 * wide, 0.3],
        [0.06 * wide, 0.42],
        [0.055 * wide, h - 0.16],
        [0.09 * wide, h - 0.12],
        [0.2 * wide, h - 0.05],
      ],
      x,
      0,
      0,
      36,
    );
  }
  return s.group;
};

/** A door leaf of three panels, hung at x = 0 and running to −x. */
const door: Build = (m, { w, h }) => {
  const s = new Workshop();
  const thick = 0.045;
  s.box(m.walnut, w, h, thick, -w / 2);
  const fields: WallPiece[] = [
    [0.26, 0.82],
    [0.96, 1.06],
    [1.2, h - 0.12],
  ].map(([y0, y1]) => ({ u0: -w + 0.12, u1: -0.12, y0: y0 as number, y1: y1 as number }));
  for (const side of [1, -1] as const) {
    s.panels(m.walnut, fields, thick / 2, FIELD, side);
    const z = side * (thick / 2);
    s.box(m.brass, w - 0.06, 0.16, 0.003, -w / 2, 0.03, z + side * 0.001);
    s.box(m.brass, 0.045, 0.2, 0.004, -w + 0.06, 0.95, z + side * 0.002);
    s.rod(m.brass, 0.008, 0.045, -w + 0.06, 1.06, z + side * 0.024).rotation.x = Math.PI / 2;
    s.rod(m.brass, 0.009, 0.12, -w + 0.115, 1.06, z + side * 0.046).rotation.z = Math.PI / 2;
  }
  for (const y of [0.22, h / 2, h - 0.22]) s.rod(m.brass, 0.011, 0.09, 0.004, y, 0);
  return s.group;
};

/** The doors of a lift: two leaves of steel in a frame, a lit button beside them, an arrow above. */
const lift: Build = (m, { w, h }) => {
  const s = new Workshop();
  const rim = 0.09;
  for (const x of [-1, 1]) s.box(m.doorSteel, rim, h, 0.12, x * (w / 2 - rim / 2), 0, 0);
  s.box(m.doorSteel, w, rim * 1.6, 0.12, 0, h - rim * 1.6, 0);
  const leaf = (w - 2 * rim) / 2;
  for (const x of [-1, 1]) {
    s.box(m.doorSteel, leaf - 0.004, h - rim * 1.6, 0.03, (x * leaf) / 2, 0, 0);
    s.box(m.doorSteel, 0.012, h - rim * 1.6, 0.036, x * 0.012, 0, 0);
  }
  s.box(m.darkSteel, w - 2 * rim, 0.012, 0.2, 0, 0, 0.05);
  s.box(m.darkSteel, 0.3, 0.07, 0.01, 0, h - 0.11, 0.063);
  s.box(m.shade, 0.05, 0.035, 0.004, 0.06, h - 0.092, 0.07);
  s.box(m.darkSteel, 0.05, 0.035, 0.004, -0.06, h - 0.092, 0.07);
  return s.group;
};

const bin: Build = (m, { w, h }) => {
  const s = new Workshop();
  const r = w / 2;
  s.turned(
    m.doorSteel,
    [
      [r * 0.92, 0],
      [r * 0.92, 0.02],
      [r * 0.96, 0.025],
      [r, h - 0.04],
      [r, h - 0.01],
      [r * 0.95, h],
      [r * 0.9, h],
      [r * 0.88, h - 0.2],
    ],
    0,
    0,
    0,
    40,
  );
  s.turned(
    m.darkSteel,
    [
      [r * 0.89, h - 0.18],
      [0.001, h - 0.18],
    ],
    0,
    0,
    0,
    40,
  );
  return s.group;
};

/** A banker's lamp: brass, and a shade of green glass lying across it. */
const deskLamp: Build = (m, { h }) => {
  const s = new Workshop();
  s.turned(m.brass, [
    [0.085, 0],
    [0.085, 0.012],
    [0.06, 0.024],
    [0.022, 0.034],
    [0.013, 0.05],
    [0.011, h - 0.1],
    [0.018, h - 0.09],
    [0.011, h - 0.075],
    [0.008, h - 0.03],
  ]);
  // Half a pipe, seen from both sides: its glass glows, and so does the bulb in it.
  const sides = 14;
  const [r, long] = [0.062, 0.27];
  const position: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) =>
    position.push(...a, ...b, ...c, ...a, ...c, ...d);
  const at = (i: number, x: number, less: number) => {
    const a = (i / sides) * Math.PI;
    return [x, h - 0.07 + Math.sin(a) * (r - less), Math.cos(a) * (r - less)];
  };
  for (let i = 0; i < sides; i++) {
    const [x0, x1] = [-long / 2, long / 2];
    quad(at(i, x0, 0), at(i, x1, 0), at(i + 1, x1, 0), at(i + 1, x0, 0));
    quad(at(i + 1, x0, 0.004), at(i + 1, x1, 0.004), at(i, x1, 0.004), at(i, x0, 0.004));
    for (const x of [x0, x1]) {
      const middle = [x, h - 0.07, 0];
      const [p, q] = [at(i, x, 0), at(i + 1, x, 0)];
      position.push(...middle, ...p, ...q, ...middle, ...q, ...p);
    }
  }
  const glass = new BufferGeometry();
  glass.setAttribute('position', new Float32BufferAttribute(position, 3));
  glass.setAttribute(
    'uv',
    new Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2),
  );
  glass.computeVertexNormals();
  s.put(glass, m.shade);
  s.rod(m.lamp, 0.018, long - 0.05, 0, h - 0.055, 0).rotation.z = Math.PI / 2;
  s.rod(m.brass, 0.002, 0.07, 0.06, h - 0.11, 0.03, 6);
  return s.group;
};

/** A ring of globes on brass arms. It hangs from y = 0. */
const chandelier: Build = (m, { w, h }) => {
  const s = new Workshop();
  const r = w / 2 - 0.06;
  s.turned(m.brass, [
    [0.012, -h + 0.05],
    [0.045, -h + 0.075],
    [0.06, -h + 0.11],
    [0.04, -h + 0.15],
    [0.016, -h + 0.175],
    [0.012, -0.04],
    [0.03, -0.035],
    [0.075, -0.015],
    [0.08, 0],
  ]);
  s.ball(m.brass, 0.022, 0, -h + 0.035);
  const ring: Outline = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return [r + Math.cos(a) * 0.012, -h + 0.13 + Math.sin(a) * 0.012] as const;
  });
  s.turned(m.brass, ring, 0, 0, 0, 56);
  const arms = 8;
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2;
    const [c, z] = [Math.cos(a), Math.sin(a)];
    const arm = s.rod(m.brass, 0.007, r, (c * r) / 2, -h + 0.12, (z * r) / 2, 8);
    arm.rotation.set(0, -a, Math.PI / 2, 'YXZ');
    s.turned(
      m.brass,
      [
        [0.03, 0],
        [0.036, 0.012],
        [0.024, 0.02],
      ],
      c * r,
      -h + 0.14,
      z * r,
      16,
    );
    s.ball(m.lamp, 0.052, c * r, -h + 0.2, z * r);
  }
  return s.group;
};

/** A small round lamp let into the ceiling. */
const spot: Build = (m, { w }) => {
  const s = new Workshop();
  const r = w * 0.9;
  s.turned(m.brass, [
    [r * 0.72, -0.012],
    [r * 0.95, -0.014],
    [r, -0.006],
    [r, 0],
  ]);
  s.turned(m.lamp, [
    [0.001, -0.01],
    [r * 0.74, -0.01],
  ]);
  return s.group;
};

/**
 * What is built from the banks' own wood, brass and stone. The rest comes from scans
 * (furnishings.ts).
 * Pattern: Strategy (one builder per piece) — Why: a new piece of furniture is one more line here.
 */
export const BUILT: Partial<Readonly<Record<FurniturePieceId, Build>>> = {
  Column_Round3: column,
  Carpet_1: rug,
  Carpet_Round: roundRug,
  Shelf_Large: shelves,
  Bookshelf: shelves,
  Drawer_2: desk,
  Drawer_3: desk,
  Table_RoundLarge: table,
  Table_RoundSmall: table,
  Door_1: door,
  Door_Double: lift,
  Trashcan_Cylindric: bin,
  Light_Desk: deskLamp,
  Light_Chandelier: chandelier,
  Light_Small: spot,
};
