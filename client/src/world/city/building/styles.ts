import type { Rng } from '@heist/shared';
import type { Tint } from './CityGeometry';
import type { Surface } from './surfaces';

/** A surface and the paints it comes in. */
export interface Coat {
  readonly surface: Surface;
  readonly tints: readonly Tint[];
}

export interface WindowKind {
  readonly width: number;
  readonly height: number;
  /** Above the floor (m). */
  readonly sill: number;
  /** Beside each other in one bay. */
  readonly pair: 1 | 2;
  /** Panes across and up. */
  readonly across: number;
  readonly up: number;
}

export type Crown = 'bracket' | 'stone' | 'plain' | 'metal';

/** How a kind of house is built. One table per kind; the builder reads it. */
export interface HouseStyle {
  readonly walls: readonly Coat[];
  /** The ground floor, when it is not like the rest. */
  readonly base?: readonly Coat[];
  /** Sills, lintels and bands. */
  readonly trim: Coat;
  readonly frames: readonly Tint[];
  /** Width of one bay (m). */
  readonly bay: number;
  readonly window: WindowKind;
  readonly crown: Crown;
  /** Chances, 0 … 1. */
  readonly fireEscape: number;
  readonly balconies: number;
  readonly shutters: number;
  readonly coolers: number;
  /** A band of trim at every floor. */
  readonly bands: boolean;
  /** Pillars of trim at its corners. */
  readonly corners: boolean;
  readonly office: boolean;
  /** Roll-up doors on the ground floor. */
  readonly gates: number;
}

/** A tower is a skin of glass or stone over many floors, not a wall with holes. */
export type TowerSkin = 'glass' | 'deco' | 'grid';
export interface TowerStyle {
  readonly tower: TowerSkin;
}

const plain = (surface: Surface, ...tints: Tint[]): Coat => ({
  surface,
  tints: tints.length ? tints : [[1, 1, 1]],
});
const WHITE: Tint = [0.86, 0.85, 0.8];
const BLACK: Tint = [0.03, 0.035, 0.035];
const GREEN: Tint = [0.05, 0.11, 0.075];
const BROWN: Tint = [0.12, 0.07, 0.045];
const STONE: Tint = [1, 0.96, 0.88];
const SASH: WindowKind = { width: 1.1, height: 1.75, sill: 0.7, pair: 1, across: 1, up: 2 };

const NOTHING = {
  fireEscape: 0,
  balconies: 0,
  shutters: 0,
  coolers: 0,
  bands: false,
  corners: false,
  office: false,
  gates: 0,
} as const;

export const HOUSES = {
  /** Brick flats with fire escapes, as on every other corner of an old American city. */
  walkup: {
    ...NOTHING,
    walls: [
      plain('brickRed', [1, 1, 1], [0.85, 0.8, 0.78]),
      plain('brickBrown', [1, 1, 1], [0.8, 0.72, 0.66]),
      plain('brickDark', [1, 1, 1], [1, 0.85, 0.75]),
    ],
    base: [plain('stucco', [0.3, 0.2, 0.15], [0.5, 0.45, 0.38]), plain('limestone')],
    trim: plain('stucco', STONE, [0.62, 0.56, 0.47]),
    frames: [WHITE, BLACK, GREEN, BROWN],
    bay: 2.5,
    window: SASH,
    crown: 'bracket',
    fireEscape: 0.62,
    coolers: 0.16,
  },
  /** The same flats, painted over. */
  painted: {
    ...NOTHING,
    walls: [
      plain(
        'brickPainted',
        [0.86, 0.82, 0.72],
        [0.55, 0.6, 0.62],
        [0.72, 0.42, 0.32],
        [0.42, 0.5, 0.42],
        [0.9, 0.88, 0.85],
      ),
    ],
    trim: plain('stucco', WHITE, [0.2, 0.22, 0.24]),
    frames: [WHITE, BLACK],
    bay: 2.6,
    window: { ...SASH, width: 1.2 },
    crown: 'bracket',
    fireEscape: 0.45,
    coolers: 0.1,
  },
  /** Stone from before the war: heavy at the foot, a band at every floor, a deep cornice. */
  prewar: {
    ...NOTHING,
    walls: [
      plain('limestone', [1, 1, 1], [0.86, 0.82, 0.78]),
      plain('brickBrown', [1.0, 0.92, 0.84]),
    ],
    base: [plain('limestone', [0.8, 0.78, 0.74]), plain('granite', [1, 1, 1])],
    trim: plain('stucco', STONE),
    frames: [BLACK, GREEN, BROWN],
    bay: 3.1,
    window: { width: 0.95, height: 1.85, sill: 0.6, pair: 2, across: 1, up: 2 },
    crown: 'stone',
    balconies: 0.2,
    bands: true,
    corners: true,
  },
  /** Rendered and painted in warm colours, with shutters and little balconies. */
  stucco: {
    ...NOTHING,
    walls: [
      plain(
        'plaster',
        [0.93, 0.72, 0.42],
        [0.85, 0.5, 0.38],
        [0.92, 0.86, 0.7],
        [0.55, 0.68, 0.72],
        [0.62, 0.7, 0.52],
        [0.9, 0.66, 0.6],
      ),
    ],
    trim: plain('stucco', WHITE),
    frames: [WHITE, BROWN, GREEN],
    bay: 2.7,
    window: { width: 1.05, height: 1.65, sill: 0.75, pair: 1, across: 2, up: 1 },
    crown: 'plain',
    balconies: 0.45,
    shutters: 0.6,
    coolers: 0.08,
  },
  /** Flats of the sixties and later: concrete, wide windows, balconies in a row. */
  modern: {
    ...NOTHING,
    walls: [
      plain('concrete', [1, 1, 1]),
      plain('stucco', [0.82, 0.8, 0.76], [0.45, 0.46, 0.47]),
      plain('concreteOld'),
    ],
    trim: plain('metal', [0.25, 0.26, 0.27]),
    frames: [BLACK, [0.35, 0.36, 0.37]],
    bay: 3.7,
    window: { width: 2.9, height: 1.7, sill: 0.8, pair: 1, across: 3, up: 1 },
    crown: 'metal',
    balconies: 0.7,
    bands: true,
  },
  /** Old works turned into flats: tall windows of many small panes. */
  loft: {
    ...NOTHING,
    walls: [
      plain('brickDark'),
      plain('brickRed', [0.8, 0.74, 0.7]),
      plain('concreteOld', [0.9, 0.9, 0.9]),
    ],
    trim: plain('concrete', [0.85, 0.85, 0.85]),
    frames: [BLACK, GREEN, [0.16, 0.19, 0.2]],
    bay: 3.5,
    window: { width: 2.7, height: 2.05, sill: 0.55, pair: 1, across: 4, up: 3 },
    crown: 'plain',
    fireEscape: 0.4,
    corners: true,
    office: true,
    gates: 0.5,
  },
  /** Sheds of the harbour: painted corrugated iron and a strip of windows. */
  shed: {
    ...NOTHING,
    walls: [
      plain(
        'corrugated',
        [0.5, 0.16, 0.1],
        [0.16, 0.3, 0.4],
        [0.2, 0.34, 0.26],
        [0.55, 0.56, 0.55],
        [0.6, 0.45, 0.2],
      ),
    ],
    base: [plain('concreteOld')],
    trim: plain('metal', [0.35, 0.36, 0.36]),
    frames: [BLACK],
    bay: 4.2,
    window: { width: 3.6, height: 1.1, sill: 1.5, pair: 1, across: 4, up: 1 },
    crown: 'metal',
    office: true,
    gates: 0.85,
  },
  /** A bank with a real inside. Its own walls stand right behind, so its windows are not deep. */
  bank: {
    ...NOTHING,
    walls: [plain('limestone')],
    base: [plain('granite', [1, 1, 1])],
    trim: plain('stucco', STONE),
    frames: [BLACK],
    bay: 3.2,
    window: { width: 1.5, height: 1.9, sill: 0.6, pair: 1, across: 2, up: 2 },
    crown: 'stone',
    bands: true,
    corners: true,
    office: true,
  },
} as const satisfies Readonly<Record<string, HouseStyle>>;

export const TOWERS = {
  glass: { tower: 'glass' },
  deco: { tower: 'deco' },
  grid: { tower: 'grid' },
} as const satisfies Readonly<Record<string, TowerStyle>>;

export type HouseId = keyof typeof HOUSES;
export type TowerId = keyof typeof TOWERS;
export type StyleId = HouseId | TowerId;
export const isTower = (id: StyleId): id is TowerId => id in TOWERS;

/** What is built where, and how often. */
const DISTRICTS: Readonly<Record<string, readonly (readonly [HouseId, number])[]>> = {
  downtown: [
    ['prewar', 4],
    ['modern', 3],
    ['loft', 1],
  ],
  'old-town': [
    ['walkup', 5],
    ['prewar', 2],
    ['painted', 2],
  ],
  docks: [
    ['loft', 4],
    ['shed', 3],
    ['walkup', 1],
  ],
  market: [
    ['stucco', 4],
    ['walkup', 2],
    ['painted', 2],
  ],
  heights: [
    ['stucco', 2],
    ['walkup', 2],
    ['modern', 2],
    ['painted', 2],
  ],
};
const TOWER_SHARES: readonly (readonly [TowerId, number])[] = [
  ['glass', 5],
  ['deco', 4],
  ['grid', 2],
];
/** From this many storeys a building is a tower. */
export const TOWER_FROM = 9;

const drawFrom = <T>(rng: Rng, table: readonly (readonly [T, number])[]): T =>
  rng.weightedPick(
    table.map(([id]) => id),
    table.map(([, share]) => share),
  );

export function pickStyle(district: string, storeys: number, rng: Rng): StyleId {
  const house = drawFrom(rng, DISTRICTS[district] ?? DISTRICTS.downtown ?? []);
  const tower = drawFrom(rng, TOWER_SHARES);
  return storeys >= TOWER_FROM ? tower : house;
}

/** Downtown: floors on top of those the server knows, by how far (in blocks) from the middle. */
const HEIGHTS = [
  { within: 1.1, least: 16, most: 38, chance: 0.92 },
  { within: 1.6, least: 10, most: 24, chance: 0.75 },
  { within: 9, least: 3, most: 11, chance: 0.5 },
] as const;
/** The tallest building of the city, and those that stand out in the other districts. */
const TALLEST = 52;

/**
 * How many floors are drawn. The game's own walls end at 2 to 12 storeys; nobody gets higher than
 * the street, so a tower may go on above them without the server knowing.
 */
export function drawnStoreys(
  storeys: number,
  district: string,
  fromMiddle: number,
  landmark: boolean,
  rng: Rng,
): number {
  const [more, chance] = [rng.next(), rng.next()];
  if (district !== 'downtown') return storeys;
  if (landmark) return TALLEST;
  const zone = HEIGHTS.find((h) => fromMiddle <= h.within) ?? HEIGHTS[2];
  if (chance > zone.chance) return storeys;
  // Squared: many middling ones, and a few that stand out.
  return storeys + Math.round(zone.least + (zone.most - zone.least) * more * more);
}
