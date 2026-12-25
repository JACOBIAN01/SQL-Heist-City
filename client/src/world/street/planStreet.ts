import { SeededRng, type CityBlock, type CityLayout, type Rect, type Rng } from '@heist/shared';

import { TREE_KINDS, type TreeKind } from '../nature/growTree';
import { busStopSide, planSignals, planSigns, type SignFace } from './signs/signals';

export const PROP_KINDS = [
  'lamp',
  ...TREE_KINDS,
  'grate',
  'planter',
  'bench',
  'bin',
  'hydrant',
  'bollard',
  'crates',
  'stall',
  'newsbox',
  'meter',
  'mailbox',
  'cabinet',
  'bags',
  'shelter',
  'signal',
  'sign',
] as const;
export type PropKind = (typeof PROP_KINDS)[number];

/** Something standing on the sidewalk by the kerb. */
export interface StreetProp {
  readonly kind: PropKind;
  readonly x: number;
  readonly z: number;
  /** Radians; 0 faces +z (toward the street it stands at). */
  readonly turn: number;
  /** Where the ground is (m), when not on a sidewalk. */
  readonly y?: number;
  /** What a signal or a sign shows. */
  readonly face?: SignFace;
  /** No two trees are the same height or the same green. */
  readonly scale?: number;
  readonly tint?: number;
}

/** An awning and the sign over it, flat against a house front. */
export interface Shopfront {
  readonly x: number;
  readonly z: number;
  /** Radians; 0 faces +z. */
  readonly turn: number;
  readonly width: number;
  /** Index in SHOP_NAMES. */
  readonly name: number;
  readonly color: number;
}

export interface StreetPlan {
  readonly props: readonly StreetProp[];
  readonly shops: readonly Shopfront[];
}

/** Names over shop doors. Plain words: no real business is meant. */
export const SHOP_NAMES = [
  'BAKERY',
  'BOOKS',
  'PIZZA',
  'FLOWERS',
  'RECORDS',
  'TOOLS',
  'LAUNDRY',
  'NOODLES',
  'BARBER',
  'COFFEE',
  'GROCER',
  'REPAIRS',
  'MAPS & MAIL',
  'SHOES',
  'PHARMACY',
  'BICYCLES',
  'FISH MARKET',
  'CHANDLERY',
  'STATIONERY',
  'ARCADE',
  'TAILOR',
  'SANDWICHES',
  'CLOCKS',
  'INSURANCE',
] as const;
const named = (...names: (typeof SHOP_NAMES)[number][]) => names.map((n) => SHOP_NAMES.indexOf(n));

interface DistrictStyle {
  /** What stands between the lamps, drawn evenly. */
  readonly between: readonly PropKind[];
  /** Whether you pay for parking here. */
  readonly meters?: boolean;
  /** Chance (0–1) that a stretch of house front is a shop. */
  readonly shops: number;
  readonly names: readonly number[];
  readonly awnings: readonly number[];
}

/** How each district dresses its streets (43.4), so that each reads as a place of its own. */
const STYLES: Readonly<Record<string, DistrictStyle>> = {
  downtown: {
    between: ['newsbox', 'bin', 'plane', 'mailbox', 'cabinet', 'hydrant'],
    meters: true,
    shops: 0.35,
    names: named('COFFEE', 'INSURANCE', 'SANDWICHES', 'STATIONERY', 'PHARMACY', 'TAILOR'),
    awnings: [0x27364a, 0x3d4650, 0x5a2b2b],
  },
  'old-town': {
    between: ['maple', 'bench', 'plane', 'hydrant', 'bags', 'bin'],
    meters: true,
    shops: 0.7,
    names: named('BOOKS', 'CLOCKS', 'BARBER', 'BAKERY', 'TAILOR', 'RECORDS', 'SHOES'),
    awnings: [0x7a2e24, 0x2f5a3c, 0x8a6a2a],
  },
  docks: {
    between: ['crates', 'bollard', 'crates', 'bags', 'cabinet'],
    shops: 0.3,
    names: named('FISH MARKET', 'CHANDLERY', 'REPAIRS', 'TOOLS', 'NOODLES'),
    awnings: [0x2d5f66, 0x33475c],
  },
  market: {
    between: ['stall', 'crates', 'plane', 'stall', 'bags'],
    shops: 0.9,
    names: named('GROCER', 'FLOWERS', 'PIZZA', 'NOODLES', 'BAKERY', 'FISH MARKET', 'LAUNDRY'),
    awnings: [0xc8472f, 0x2f8a57, 0xd9902a, 0x2f6fa8],
  },
  heights: {
    between: ['maple', 'bench', 'plane', 'maple', 'mailbox', 'bin'],
    meters: true,
    shops: 0.5,
    names: named('BOOKS', 'COFFEE', 'BICYCLES', 'ARCADE', 'STATIONERY', 'MAPS & MAIL', 'RECORDS'),
    awnings: [0x3f7a4f, 0x2f5f8f, 0xb0652a],
  },
};

const TREES: ReadonlySet<PropKind> = new Set(TREE_KINDS);
export const isTree = (kind: PropKind): kind is TreeKind => TREES.has(kind);

/** Greens from fresh to tired, and here and there a tree that has started to turn. */
const GREENS = [0xffffff, 0xf0ffe0, 0xe2f0d0, 0xfff6cf, 0xffe9a8, 0xd2e6d6] as const;
export const treeLook = (rng: Rng, least = 0.82, most = 1.12) => ({
  turn: rng.next() * Math.PI * 2,
  scale: least + (most - least) * rng.next(),
  tint: rng.pick(GREENS),
});

/** How high the earth in a planter stands (m), for what grows in it. */
export const PLANTER = { soil: 0.5 } as const;

/** From the kerb (m), between one thing and the next, and clear of the corners and their crosswalks. */
const FROM_KERB = 0.45;
const SPACING = 6.5;
/** Along a side (m): beside two of its parking places, and where the bus stops, between them. */
const METERS_AT = [15.2, 44] as const;
const BUS_STOP = 3;
const CORNER = 6;
const SHOP_WIDTH = 5;
const SHOP_GAP = 1;

interface Side {
  /** Start of the side, the way along it, and the way out to the street. */
  readonly x: number;
  readonly z: number;
  readonly ax: number;
  readonly az: number;
  readonly turn: number;
  readonly length: number;
}

/** The four sides of a rectangle, each facing out; turn 0 is the one toward +z. */
function sidesOf(r: Rect): Side[] {
  const w = r.maxX - r.minX;
  const d = r.maxZ - r.minZ;
  return [
    { x: r.minX, z: r.maxZ, ax: 1, az: 0, turn: 0, length: w },
    { x: r.maxX, z: r.maxZ, ax: 0, az: -1, turn: Math.PI / 2, length: d },
    { x: r.maxX, z: r.minZ, ax: -1, az: 0, turn: Math.PI, length: w },
    { x: r.minX, z: r.minZ, ax: 0, az: 1, turn: -Math.PI / 2, length: d },
  ];
}

/**
 * Lamps, trees, benches, stalls, awnings and signs for the whole city (43.4), from its seed, so
 * every client dresses it alike. Only to look at: nobody can bump into any of it, and a car sends
 * it flying, so nothing here has to be told to the server.
 */
export function planStreet(city: CityLayout): StreetPlan {
  const rng = new SeededRng(`city-street:${city.settings.seed}`);
  const props: StreetProp[] = [];
  const shops: Shopfront[] = [];
  for (const block of city.blocks) {
    const own = rng.fork(`${block.ix},${block.iz}`);
    const style = STYLES[block.district] ?? (STYLES.downtown as DistrictStyle);
    const sides = sidesOf(block.outer);
    for (const side of sides) {
      const stop = busStopSide(block) === sides.indexOf(side);
      kerbside(side, style, own, props, stop);
    }
    shopfronts(block, style, own, shops);
    for (const lot of block.lots)
      if (lot.use === 'plaza') plaza(lot.rect, own.fork('plaza'), props);
  }
  props.push(...planSignals(city), ...planSigns(city));
  return { props, shops };
}

function kerbside(
  side: Side,
  style: DistrictStyle,
  rng: Rng,
  out: StreetProp[],
  busStop: boolean,
): void {
  const count = Math.floor((side.length - 2 * CORNER) / SPACING);
  const start = (side.length - count * SPACING) / 2;
  const inX = -Math.sin(side.turn) * FROM_KERB;
  const inZ = -Math.cos(side.turn) * FROM_KERB;
  const put = (kind: PropKind, along: number, look: Partial<StreetProp> = {}) =>
    out.push({
      kind,
      x: side.x + side.ax * along + inX,
      z: side.z + side.az * along + inZ,
      turn: side.turn,
      ...look,
    });
  for (let i = 0; i <= count; i++) {
    const along = start + i * SPACING;
    const kind = i % 2 === 0 ? 'lamp' : rng.pick(style.between);
    if (busStop && i === BUS_STOP) put('shelter', along);
    else if (isTree(kind)) {
      put('grate', along);
      put(kind, along, treeLook(rng));
    } else put(kind, along);
  }
  if (style.meters) for (const along of METERS_AT) put('meter', along);
}

/** A small square between the houses: planters at its corners, trees along it, benches that look in. */
function plaza(r: Rect, rng: Rng, out: StreetProp[]): void {
  // The ground inside a block lies as low as the road.
  const y = -0.02;
  const [cx, cz] = [(r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2];
  const [w, d] = [(r.maxX - r.minX) / 2 - 2.5, (r.maxZ - r.minZ) / 2 - 2.5];
  if (Math.min(w, d) < 2.5) return;
  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ] as const) {
    const [x, z] = [cx + sx * w, cz + sz * d];
    out.push({ kind: 'planter', x, z, y, turn: 0 });
    out.push({ kind: 'bush', x, z, y: y + PLANTER.soil, ...treeLook(rng, 0.62, 0.78) });
  }
  for (const side of sidesOf(r)) {
    const [mx, mz] = [side.x + (side.ax * side.length) / 2, side.z + (side.az * side.length) / 2];
    const into = (m: number) => ({
      x: mx - Math.sin(side.turn) * m,
      z: mz - Math.cos(side.turn) * m,
    });
    out.push({ kind: 'grate', ...into(2.5), y, turn: 0 });
    out.push({ kind: rng.pick(['maple', 'plane'] as const), ...into(2.5), y, ...treeLook(rng) });
    out.push({ kind: 'bench', ...into(3.7), y, turn: side.turn + Math.PI });
  }
}

/** Shops along every house front that looks onto a street; banks, plazas and the hospital have none. */
function shopfronts(block: CityBlock, style: DistrictStyle, rng: Rng, out: Shopfront[]): void {
  const inner = block.inner;
  for (const lot of block.lots) {
    if (lot.use !== 'building') continue;
    for (const building of lot.buildings) {
      const r = building.rect;
      const onStreet = [
        r.maxZ === inner.maxZ,
        r.maxX === inner.maxX,
        r.minZ === inner.minZ,
        r.minX === inner.minX,
      ];
      sidesOf(r).forEach((side, k) => {
        if (!onStreet[k]) return;
        const count = Math.floor((side.length - SHOP_GAP) / (SHOP_WIDTH + SHOP_GAP));
        const start = (side.length - count * (SHOP_WIDTH + SHOP_GAP)) / 2;
        for (let i = 0; i < count; i++) {
          const along = start + (i + 0.5) * (SHOP_WIDTH + SHOP_GAP);
          if (!rng.bool(style.shops)) continue;
          out.push({
            x: side.x + side.ax * along,
            z: side.z + side.az * along,
            turn: side.turn,
            width: SHOP_WIDTH,
            name: rng.pick(style.names),
            color: rng.pick(style.awnings),
          });
        }
      });
    }
  }
}
