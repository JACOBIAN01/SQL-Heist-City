import {
  PARKING_OFFSET,
  PARKING_SLOTS,
  SeededRng,
  STOP_LINE,
  type CityBlock,
  type CityLayout,
  type Rng,
} from '@heist/shared';
import type { CellName } from './paintSheet';

/** One flat picture on the ground (or on a wall): which, where, how large and which way up. */
export interface Mark {
  readonly cell: CellName;
  readonly x: number;
  readonly z: number;
  /** Height above the street (m). */
  readonly y: number;
  /** The way its top points on the ground, of length 1. */
  readonly dx: number;
  readonly dz: number;
  readonly wide: number;
  readonly long: number;
  readonly tint: number;
  /** How much of it traffic has worn away, 0 to 1. */
  readonly wear: number;
  /** Iron shines. */
  readonly metal?: boolean;
  /** Stands upright, facing (dx, dz), its middle at `y`. */
  readonly upright?: boolean;
}

const WHITE = 0xe9e8e2;
const YELLOW = 0xe3ab2c;
const PLAIN = 0xffffff;
const TAGS = ['tag0', 'tag1', 'tag2', 'tag3', 'tag4', 'tag5', 'tag6', 'tag7'] as const;

/** From the centre line to the middle of a lane (m), as the traffic drives (TrafficSystem). */
const LANE = 2.6;
/** What lies deeper is drawn first: a patch, the cracks in it, the paint over them, a lid. */
const LAYERS: Readonly<Partial<Record<CellName, number>>> = {
  track: 0,
  patch: 1,
  crazed: 2,
  crack: 2,
  seal: 3,
  oil: 4,
  spill: 4,
  solid: 5,
  straight: 5,
  left: 5,
  right: 5,
  slow: 5,
  school: 5,
  studs: 5,
  skid: 6,
};
const TOP = 7;

/** The top of the sidewalk (m). */
const KERB = 0.15;

/**
 * A stretch of street between two junctions. Marks are placed by how far along it they are and how
 * far to the right of its centre line, whichever way the street runs.
 */
class Strip {
  constructor(
    private readonly out: Mark[],
    private readonly x: number,
    private readonly z: number,
    private readonly ux: number,
    private readonly uz: number,
    readonly length: number,
  ) {}

  /** The same stretch, seen by who drives the other way. */
  back(): Strip {
    const { x, z, ux, uz, length } = this;
    return new Strip(this.out, x + ux * length, z + uz * length, -ux, -uz, length);
  }

  put(
    cell: CellName,
    along: number,
    right: number,
    wide: number,
    long: number,
    more: Partial<Pick<Mark, 'tint' | 'wear' | 'metal' | 'y'>> & {
      readonly turned?: boolean;
    } = {},
  ): void {
    const { ux, uz } = this;
    const { turned, ...rest } = more;
    this.out.push({
      cell,
      x: this.x + ux * along - uz * right,
      z: this.z + uz * along + ux * right,
      y: 0,
      dx: turned ? -uz : ux,
      dz: turned ? ux : uz,
      wide,
      long,
      tint: PLAIN,
      wear: 0,
      ...rest,
    });
  }
}

/**
 * Everything painted on, let into and spilled on the streets of a city (Phase 59.1), from its seed.
 * To look at only. The lines are where the server's cars keep to them ({@link STOP_LINE}).
 */
export function planPaint(city: CityLayout): Mark[] {
  const rng = new SeededRng(`street-paint:${city.settings.seed}`);
  const out: Mark[] = [];
  const { streetLinesX: xs, streetLinesZ: zs } = city;
  const half = city.settings.streetWidth / 2;
  const between = (a: number, b: number) => b - a - 2 * half;
  zs.forEach((z, j) =>
    xs.forEach((x, i) => {
      junction(out, x, z, half, rng.fork(`j${i},${j}`));
      const [right, down] = [xs[i + 1], zs[j + 1]];
      if (right !== undefined)
        street(new Strip(out, x + half, z, 1, 0, between(x, right)), half, rng.fork(`h${i},${j}`));
      if (down !== undefined)
        street(new Strip(out, x, z + half, 0, 1, between(z, down)), half, rng.fork(`v${i},${j}`));
    }),
  );
  for (const block of city.blocks) sidewalk(out, block, city, rng.fork(`s${block.ix},${block.iz}`));
  return out.sort((a, b) => layer(a.cell) - layer(b.cell));
}

const layer = (cell: CellName): number => LAYERS[cell] ?? TOP;

function street(strip: Strip, half: number, rng: Rng): void {
  const { length } = strip;
  const clear = STOP_LINE.line + STOP_LINE.wide + 0.3;
  // The middle: two yellow lines.
  for (const side of [-0.15, 0.15])
    strip.put('solid', length / 2, side, 0.11, length - 2 * clear, { tint: YELLOW, wear: 0.45 });
  for (const way of [strip, strip.back()]) lane(way, half, clear, rng);
  // What the years have done to it.
  for (let i = rng.int(1, 3); i > 0; i--)
    strip.put('crack', at(rng, length), spread(rng, half - 1.5), 2.4, 5 + rng.next() * 3, {
      turned: rng.bool(0.25),
    });
  for (let i = rng.int(0, 2); i > 0; i--)
    strip.put('seal', at(rng, length), spread(rng, half - 1.5), 2.6, 5 + rng.next() * 4);
  if (rng.bool(0.6))
    strip.put(
      'patch',
      at(rng, length),
      spread(rng, half - 2),
      1.6 + rng.next(),
      2 + 4 * rng.next(),
    );
  if (rng.bool(0.5))
    strip.put('crazed', at(rng, length), spread(rng, half - 2), 2.6, 2.4 + 2 * rng.next());
  strip.put(rng.pick(['manhole', 'sewer']), at(rng, length), spread(rng, 2), 0.86, 0.86, {
    metal: true,
  });
  if (rng.bool(0.6))
    strip.put('cover', at(rng, length), spread(rng, half - 1), 0.62, 0.62, { metal: true });
}

/** The right-hand lane, up to the junction it leads to. */
function lane(way: Strip, half: number, clear: number, rng: Rng): void {
  const { length } = way;
  const back = (metres: number) => length - metres;
  for (const side of [-0.78, 0.78])
    way.put('track', length / 2, LANE + side, 0.62, length, { wear: 0.25 });
  // A crossing at the end, bars along the way cars go; the other lane draws the other half of it.
  for (let c = 0.5; c < half - 0.3; c += 1)
    way.put('solid', back(STOP_LINE.crossing + STOP_LINE.deep / 2), c, 0.5, STOP_LINE.deep, {
      tint: WHITE,
      wear: 0.6,
    });
  for (let c = 0.5; c < half - 0.3; c += 1)
    way.put('solid', STOP_LINE.crossing + STOP_LINE.deep / 2, c, 0.5, STOP_LINE.deep, {
      tint: WHITE,
      wear: 0.6,
    });
  way.put(
    'solid',
    back(STOP_LINE.line + STOP_LINE.wide / 2),
    half / 2 + 0.1,
    half - 0.5,
    STOP_LINE.wide,
    {
      tint: WHITE,
      wear: 0.5,
    },
  );
  if (rng.bool(0.65))
    way.put(
      rng.pick(['straight', 'right', 'left', 'straight']),
      back(clear + 5.5),
      LANE - 0.6,
      1.5,
      3.6,
      {
        tint: WHITE,
        wear: 0.55,
      },
    );
  else if (rng.bool(0.35))
    way.put(rng.pick(['slow', 'school']), back(clear + 8), LANE - 0.5, 3, 2, {
      tint: WHITE,
      wear: 0.55,
    });
  // Cars that wait drip; some of them braked late.
  way.put('spill', back(clear + 3), LANE - 0.2, 1.8, 6);
  if (rng.bool(0.45))
    way.put('skid', back(clear + 1.5 + 3 * rng.next()), LANE, 5 + 3 * rng.next(), 2.1, {
      turned: true,
    });
  // Parking bays along the kerb.
  const start = half;
  for (const slot of PARKING_SLOTS) {
    const middle = slot - start;
    for (const end of [-2.9, 2.9]) {
      way.put('solid', middle + end, PARKING_OFFSET - 0.05, 2, 0.1, { tint: WHITE, wear: 0.5 });
      way.put('solid', middle + end - Math.sign(end) * 0.35, PARKING_OFFSET - 1.05, 0.1, 0.8, {
        tint: WHITE,
        wear: 0.5,
      });
    }
    if (rng.bool(0.6)) way.put('oil', middle - 0.8, PARKING_OFFSET - 0.1, 1.3, 1.5);
  }
  for (const end of [clear + 1.6, length / 2])
    way.put('drain', end, half - 0.32, 0.62, 0.62, { metal: true, turned: true });
  if (rng.bool(0.5)) way.put('leaves', at(rng, length), half - 0.45, 0.9, 1.6 + rng.next());
  if (rng.bool(0.5)) way.put('paper', at(rng, length), half - 0.5, 0.9, 0.9);
}

function junction(out: Mark[], x: number, z: number, half: number, rng: Rng): void {
  const strip = new Strip(out, x, z - half, 0, 1, 2 * half);
  strip.put('sewer', half + spread(rng, 2), spread(rng, 2), 0.86, 0.86, { metal: true });
  strip.put('crack', half, spread(rng, 3), 3, 8, { turned: rng.bool(0.5) });
  if (rng.bool(0.6)) strip.put('seal', half, spread(rng, 3), 3, 8, { turned: rng.bool(0.5) });
  if (rng.bool(0.4)) strip.put('patch', half + spread(rng, 2), spread(rng, 2), 2.6, 2.6);
  strip.put('spill', half, spread(rng, 2), 5, 7);
}

/** The pavement round a block: knobbly slabs at the crossings, gum, leaves, lids; and sprayed walls. */
function sidewalk(out: Mark[], block: CityBlock, city: CityLayout, rng: Rng): void {
  const { outer, inner } = block;
  const wide = city.settings.sidewalkWidth;
  const y = KERB;
  const sides = [
    new Strip(out, outer.minX, outer.minZ + wide / 2, 1, 0, outer.maxX - outer.minX),
    new Strip(out, outer.maxX - wide / 2, outer.minZ, 0, 1, outer.maxZ - outer.minZ),
    new Strip(out, outer.maxX, outer.maxZ - wide / 2, -1, 0, outer.maxX - outer.minX),
    new Strip(out, outer.minX + wide / 2, outer.maxZ, 0, -1, outer.maxZ - outer.minZ),
  ];
  for (const side of sides) {
    // Where a crossing meets the kerb; the street is on the left when walking round this way.
    for (const end of [0, side.length])
      for (let k = 0; k < 5; k++) {
        const along = Math.abs(end - (STOP_LINE.crossing + 0.3 + k * 0.6));
        side.put('studs', along, -wide / 2 + 0.55, 0.6, 0.6, { y, wear: 0.25 });
      }
    for (let i = rng.int(2, 4); i > 0; i--)
      side.put('gum', at(rng, side.length), spread(rng, 0.9), 1.2, 1.2, { y });
    if (rng.bool(0.5))
      side.put('cover', at(rng, side.length), spread(rng, 0.8), 0.6, 0.6, { y, metal: true });
    if (rng.bool(0.5)) side.put('crack', at(rng, side.length), 0, 1.4, 2.4, { y, turned: true });
    if (rng.bool(0.6)) side.put('leaves', at(rng, side.length), wide / 2 - 0.6, 1, 1.8, { y });
    if (rng.bool(0.4)) side.put('paper', at(rng, side.length), spread(rng, 1), 1, 1, { y });
  }
  // Yards and alleys behind the houses.
  for (let i = 0; i < 6; i++) {
    const x = inner.minX + rng.next() * (inner.maxX - inner.minX);
    const z = inner.minZ + rng.next() * (inner.maxZ - inner.minZ);
    const yard = new Strip(out, x, z, 0, 1, 1);
    yard.put(rng.pick(['oil', 'crack', 'paper', 'leaves', 'patch']), 0, 0, 1.6, 1.6 + rng.next());
  }
}

/** Tags under the painted adverts, where a wall has no windows. */
export function tagsOn(
  walls: readonly { x: number; z: number; nx: number; nz: number; wide: number }[],
  seed: string,
): Mark[] {
  const rng = new SeededRng(`tags:${seed}`);
  return walls.flatMap(({ x, z, nx, nz, wide }) =>
    Array.from(
      { length: Math.max(1, Math.floor(wide / 4.5)) },
      (_, i, all = Math.floor(wide / 4.5)) => {
        const long = 0.9 + rng.next() * 0.5;
        const along = ((i + 0.5) / Math.max(1, all) - 0.5) * wide + spread(rng, 0.6);
        return {
          cell: rng.pick(TAGS),
          x: x + nz * along,
          z: z - nx * along,
          y: 1.15 + rng.next() * 0.5,
          dx: nx,
          dz: nz,
          wide: long * 2,
          long,
          tint: PLAIN,
          wear: 0.12,
          upright: true,
        };
      },
    ),
  );
}

/** Somewhere along a street, clear of its crossings. */
const at = (rng: Rng, length: number): number => 6 + rng.next() * Math.max(0, length - 12);
const spread = (rng: Rng, far: number): number => (rng.next() * 2 - 1) * far;
