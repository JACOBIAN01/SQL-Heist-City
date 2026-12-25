import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { SeededRng, type Rng } from '@heist/shared';
import { leafCorner, LEAVES, type LeafKind } from './leafSheet';

/** How closely a tree is drawn: next to you, down the street, on the hills. */
export type Closeness = 'near' | 'middle' | 'far';

export const TREE_KINDS = ['plane', 'maple', 'pine', 'palm', 'bush'] as const;
export type TreeKind = (typeof TREE_KINDS)[number];

interface Crown {
  /** Height of its middle, and half its height and width (m). */
  readonly at: number;
  readonly high: number;
  readonly wide: number;
}

interface Broadleaf {
  readonly trunk: number;
  readonly thick: number;
  readonly limbs: number;
  readonly twigs: number;
  /** Leaf cards at the end of each twig, and the size of one (m). */
  readonly cards: number;
  readonly card: number;
  readonly leaf: LeafKind;
  readonly bark: number;
  readonly tint: number;
  readonly crown: Crown;
}

const BROAD: Readonly<Record<'plane' | 'maple' | 'bush', Broadleaf>> = {
  plane: {
    trunk: 4.6,
    thick: 0.15,
    limbs: 8,
    twigs: 5,
    cards: 11,
    card: 0.95,
    leaf: LEAVES.lobed,
    bark: 0x8a8068,
    tint: 0xffffff,
    crown: { at: 5.3, high: 2.5, wide: 2.15 },
  },
  maple: {
    trunk: 3.6,
    thick: 0.17,
    limbs: 8,
    twigs: 5,
    cards: 11,
    card: 0.9,
    leaf: LEAVES.round,
    bark: 0x5b4a38,
    tint: 0xf4ffd8,
    crown: { at: 4.5, high: 2.1, wide: 2.35 },
  },
  bush: {
    trunk: 0.25,
    thick: 0.05,
    limbs: 6,
    twigs: 3,
    cards: 7,
    card: 0.5,
    leaf: LEAVES.round,
    bark: 0x5b4a38,
    tint: 0xd6e8b8,
    crown: { at: 0.5, high: 0.48, wide: 0.72 },
  },
};

/** Collects bark and leaves of one tree. */
class Wood {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly colour: number[] = [];
  /** How far the wind moves it (m), how much it trembles (m), and whether it is a leaf. */
  private readonly live: number[] = [];
  private readonly index: number[] = [];
  private readonly c = new Color();

  constructor(private readonly bend: (y: number) => number) {}

  get next(): number {
    return this.position.length / 3;
  }

  vertex(
    p: Vector3,
    n: Vector3,
    uv: readonly [number, number],
    hex: number,
    shade: number,
    tremble: number,
    leaf: boolean,
  ): void {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.uv.push(...uv);
    this.c.setHex(hex).multiplyScalar(shade);
    this.colour.push(this.c.r, this.c.g, this.c.b);
    this.live.push(this.bend(p.y), tremble, leaf ? 1 : 0);
  }

  quad(a: number): void {
    this.index.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }

  triangles(...corners: number[]): void {
    this.index.push(...corners);
  }

  /** A round branch along `path`, from `r0` thick to `r1`. */
  limb(path: readonly Vector3[], r0: number, r1: number, sides: number, hex: number): void {
    const first = this.next;
    const [way, side, up, n, p] = Array.from({ length: 5 }, () => new Vector3()) as [
      Vector3,
      Vector3,
      Vector3,
      Vector3,
      Vector3,
    ];
    path.forEach((at, i) => {
      way
        .copy(path[Math.min(i + 1, path.length - 1)] as Vector3)
        .sub(path[Math.max(i - 1, 0)] as Vector3)
        .normalize();
      side.set(1, 0, 0.01).addScaledVector(way, -way.x).normalize();
      up.crossVectors(way, side);
      const r = r0 + ((r1 - r0) * i) / (path.length - 1);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        n.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        p.copy(at).addScaledVector(n, r);
        this.vertex(p, n, [k / sides, at.y], hex, 0.7 + 0.3 * Math.min(1, at.y / 1.5), 0, false);
      }
    });
    const ring = sides + 1;
    for (let i = 0; i + 1 < path.length; i++)
      for (let k = 0; k < sides; k++) {
        const a = first + i * ring + k;
        this.index.push(a, a + 1, a + ring, a + 1, a + ring + 1, a + ring);
      }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    const set = (name: string, data: number[], size: number) =>
      g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
    set('position', this.position, 3);
    set('normal', this.normal, 3);
    set('uv', this.uv, 2);
    set('color', this.colour, 3);
    set('aLive', this.live, 3);
    g.setIndex(this.index);
    return g;
  }
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** A point on the crown: `share` 1 is its skin, 0 its middle. */
function inCrown(c: Crown, rng: Rng, share: number): Vector3 {
  const a = rng.next() * Math.PI * 2;
  // Fewer underneath: that is where a crown is open.
  const y = rng.next() * 1.6 - 0.6;
  const r = Math.sqrt(1 - y * y);
  return v(
    Math.cos(a) * r * c.wide * share,
    c.at + y * c.high * share,
    Math.sin(a) * r * c.wide * share,
  );
}

const LIMB_STEPS = 5;
/** A branch leaves the trunk steeply and bends out. */
function curve(from: Vector3, to: Vector3, lift: number): Vector3[] {
  const middle = from.clone().lerp(to, 0.45);
  middle.y += lift;
  return Array.from({ length: LIMB_STEPS }, (_, i) => {
    const t = i / (LIMB_STEPS - 1);
    return from
      .clone()
      .multiplyScalar((1 - t) * (1 - t))
      .addScaledVector(middle, 2 * t * (1 - t))
      .addScaledVector(to, t * t);
  });
}

/** One square with a twig on it. It is lit as part of the round crown, not as a flat square. */
function leafCard(w: Wood, at: Vector3, size: number, t: Broadleaf, rng: Rng): void {
  const { crown } = t;
  const out = v(at.x / crown.wide, (at.y - crown.at) / crown.high, at.z / crown.wide);
  const depth = Math.min(1, out.length());
  // In the middle of the crown and underneath it is dark.
  const shade =
    (0.42 + 0.58 * depth * depth) * (0.72 + 0.28 * Math.min(1, Math.max(0, out.y + 0.7)));
  out.normalize();
  const face = v(rng.next() - 0.5, rng.next() - 0.3, rng.next() - 0.5)
    .addScaledVector(out, 0.55)
    .normalize();
  // Twigs point outward and a little up.
  const up = out
    .clone()
    .add(v(rng.next() - 0.5, rng.next() * 0.9, rng.next() - 0.5))
    .addScaledVector(face, -out.dot(face))
    .normalize();
  const side = new Vector3().crossVectors(up, face).normalize();
  const [u, u2] = leafCorner(t.leaf);
  const first = w.next;
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    const p = at
      .clone()
      .addScaledVector(side, (sx * size) / 2)
      .addScaledVector(up, (sy * size) / 2);
    const n = v(p.x / crown.wide, (p.y - crown.at) / crown.high + 0.25, p.z / crown.wide)
      .normalize()
      .addScaledVector(face, 0.25)
      .normalize();
    w.vertex(
      p,
      n,
      [u + (sx + 1) / 4, u2 + (sy + 1) / 4],
      t.tint,
      shade,
      sy > 0 ? 0.045 : 0.012,
      true,
    );
  }
  w.quad(first);
}

function broadleaf(kind: 'plane' | 'maple' | 'bush', closeness: Closeness): BufferGeometry {
  const t = BROAD[kind];
  const rng = new SeededRng(`tree:${kind}`);
  const top = t.crown.at + t.crown.high;
  const w = new Wood((y) => 0.32 * Math.max(0, y / top) ** 2 * (top / 7));
  const near = closeness === 'near';
  const sides = near ? 9 : closeness === 'middle' ? 5 : 3;
  const lean = v(rng.next() * 0.3 - 0.15, 0, rng.next() * 0.3 - 0.15);
  const trunk = Array.from({ length: 6 }, (_, i) => {
    const s = i / 5;
    return v(lean.x * Math.sin(s * 3), s * t.trunk, lean.z * Math.sin(s * 2.4));
  });
  w.limb(
    near ? trunk : [trunk[0] as Vector3, trunk[5] as Vector3],
    t.thick,
    t.thick * 0.6,
    sides,
    t.bark,
  );
  // The roots spread where it goes into the ground.
  if (near && kind !== 'bush')
    w.limb([v(0, -0.05, 0), v(0, 0.12, 0), v(0, 0.4, 0)], t.thick * 1.7, t.thick, sides, t.bark);
  if (closeness === 'far') {
    for (let i = 0; i < 26; i++)
      leafCard(w, inCrown(t.crown, rng, 0.45 + 0.35 * rng.next()), t.crown.wide * 1.25, t, rng);
    return w.build();
  }
  let n = 0;
  for (let i = 0; i < t.limbs; i++) {
    const share = i / t.limbs;
    const from = v(0, t.trunk * (0.62 + 0.38 * share), 0);
    const a = i * 2.4 + rng.next() * 0.5;
    const y = -0.35 + share * 1.1;
    const flat = Math.sqrt(1 - y * y) * 0.72;
    const to = v(
      Math.cos(a) * flat * t.crown.wide,
      t.crown.at + y * t.crown.high * 0.8,
      Math.sin(a) * flat * t.crown.wide,
    );
    const path = curve(from, to, 0.25 * t.crown.high);
    if (near) w.limb(path, t.thick * 0.42, t.thick * 0.14, 6, t.bark);
    else w.limb([from, to], t.thick * 0.35, t.thick * 0.15, 3, t.bark);
    for (let k = 0; k <= t.twigs; k++) {
      const end =
        k === 0 ? to : to.clone().lerp(inCrown(t.crown, rng, 0.92), 0.35 + 0.4 * rng.next());
      if (near && k > 0)
        w.limb(
          [path[2] as Vector3, path[2]?.clone().lerp(end, 0.55) as Vector3, end],
          t.thick * 0.16,
          t.thick * 0.05,
          4,
          t.bark,
        );
      for (let c = 0; c < t.cards; c++) {
        const spot = v(rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5)
          .multiplyScalar(t.card * 1.7)
          .add(end);
        const size = t.card * (0.75 + 0.5 * rng.next());
        if (near) leafCard(w, spot, size, t, rng);
        else if (n % 4 === 0) leafCard(w, spot, size * 1.75, t, rng);
        n++;
      }
    }
  }
  return w.build();
}

/** A strip of leaf that hangs in an arc from `from`, heading `a`, first at `rise` above level. */
function arc(
  w: Wood,
  from: Vector3,
  a: number,
  long: number,
  wide: number,
  rise: number,
  fall: number,
  steps: number,
  leaf: LeafKind,
  tint: number,
  shade: number,
): void {
  const [u, u2] = leafCorner(leaf);
  const side = v(-Math.sin(a), 0, Math.cos(a));
  const at = from.clone();
  const up = v(0, 1, 0);
  const n = new Vector3();
  const first = w.next;
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    const pitch = rise - fall * s;
    const way = v(Math.cos(a) * Math.cos(pitch), Math.sin(pitch), Math.sin(a) * Math.cos(pitch));
    if (i > 0) at.addScaledVector(way, long / steps);
    n.crossVectors(side, way).normalize();
    if (n.y < 0) n.negate();
    n.addScaledVector(up, 0.4).normalize();
    for (const k of [-1, 0, 1]) {
      const p = at.clone().addScaledVector(side, (k * wide) / 2);
      // Folded along its rib, as a gutter upside down.
      p.y -= Math.abs(k) * wide * 0.16;
      w.vertex(p, n, [u + (k + 1) / 4, u2 + s / 2], tint, shade, 0.03 + 0.12 * s, true);
    }
  }
  for (let i = 0; i < steps; i++)
    for (const k of [0, 1]) {
      const b = first + i * 3 + k;
      w.triangles(b, b + 1, b + 4, b, b + 4, b + 3);
    }
}

function pine(closeness: Closeness): BufferGeometry {
  const rng = new SeededRng('tree:pine');
  const high = 9.5;
  const w = new Wood((y) => 0.3 * Math.max(0, y / high) ** 2);
  const near = closeness === 'near';
  w.limb([v(0, 0, 0), v(0.05, high / 2, 0.03), v(0, high, 0)], 0.17, 0.02, near ? 8 : 4, 0x54402e);
  const layers = near ? 26 : closeness === 'middle' ? 12 : 7;
  for (let i = 0; i < layers; i++) {
    const s = i / (layers - 1);
    const y = 1.2 + s ** 0.9 * (high - 1.45);
    const long = (1 - s) ** 0.85 * 2.3 + 0.42;
    const count = near ? 9 - Math.round(s * 3) : closeness === 'middle' ? 6 : 5;
    for (let k = 0; k < count; k++) {
      const a = ((k + rng.next() * 0.5) / count) * Math.PI * 2 + i * 1.7;
      const l = long * (0.8 + rng.next() * 0.35);
      const wide = l * (near ? 0.95 : closeness === 'middle' ? 1.1 : 1.6);
      arc(
        w,
        v(0, y, 0),
        a,
        l,
        wide,
        0.12 + s * 0.5,
        0.75,
        near ? 3 : 1,
        LEAVES.needles,
        0xdff0e0,
        0.62 + 0.38 * s,
      );
    }
  }
  return w.build();
}

function palm(closeness: Closeness): BufferGeometry {
  const rng = new SeededRng('tree:palm');
  const high = 7.6;
  const w = new Wood((y) => 0.5 * Math.max(0, y / high) ** 2);
  const near = closeness === 'near';
  const path = Array.from({ length: near ? 12 : 4 }, (_, i, all = near ? 11 : 3) => {
    const s = i / all;
    return v(0.75 * s * s, s * high, 0.18 * Math.sin(s * 3));
  });
  w.limb(path, 0.2, 0.12, near ? 10 : 5, 0x8b7a5e);
  const top = path.at(-1) as Vector3;
  const count = near ? 26 : closeness === 'middle' ? 16 : 10;
  for (let i = 0; i < count; i++) {
    const s = i / count;
    const long = 2.7 + rng.next() * 0.6;
    // The youngest stand up, the oldest hang down and turn yellow.
    arc(
      w,
      top,
      i * 2.4,
      long,
      closeness === 'far' ? 1.9 : 1.25,
      1.25 - s * 1.45,
      1.5 + s * 0.35,
      near ? 6 : closeness === 'middle' ? 4 : 2,
      LEAVES.frond,
      s > 0.86 ? 0xffd790 : 0xf2ffd2,
      1 - s * 0.35,
    );
  }
  return w.build();
}

/** The shape of a tree of this kind, its foot at the origin. The same every time. */
export function growTree(kind: TreeKind, closeness: Closeness): BufferGeometry {
  if (kind === 'pine') return pine(closeness);
  if (kind === 'palm') return palm(closeness);
  return broadleaf(kind, closeness);
}
