import type { CityLayout } from '@heist/shared';
import { planStreet, type StreetProp } from '../street/planStreet';
import { CYCLE, GREEN_ENDS, phaseOf } from '../street/signs/signals';

/** Somewhere to be, and which way to face there: 0 is +z. */
export interface Place {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
}

/** Where people have something to do. */
export interface CrowdPlaces {
  /** On benches, the ones at bus stops too. */
  readonly seats: readonly Place[];
  /** Standing about a bus stop. */
  readonly stops: readonly Place[];
}

const KERB = 0.15;
/** On a bench: sideways from its middle, and toward its back (m). */
const BENCH_SEATS = [-0.45, 0.45] as const;
const BENCH_BACK = 0.02;
/** The bench of a shelter is against its glass; the others stand in front of it. */
const SHELTER_SEATS = [-1.0, 0.1] as const;
const SHELTER_BACK = -0.82;
const SHELTER_STANDING = [
  [-1.9, 0.1],
  [1.95, -0.5],
  [-0.4, 0.05],
] as const;

export function placesIn(city: CityLayout): CrowdPlaces {
  const seats: Place[] = [];
  const stops: Place[] = [];
  const beside = (p: StreetProp, across: number, along: number, heading: number): Place => {
    const [s, c] = [Math.sin(p.turn), Math.cos(p.turn)];
    return {
      x: p.x + across * c + along * s,
      y: p.y ?? KERB,
      z: p.z - across * s + along * c,
      heading,
    };
  };
  for (const p of planStreet(city).props) {
    // A bench has its back to the road, a shelter its front.
    if (p.kind === 'bench')
      for (const x of BENCH_SEATS) seats.push(beside(p, x, BENCH_BACK, p.turn + Math.PI));
    else if (p.kind === 'shelter') {
      for (const x of SHELTER_SEATS) seats.push(beside(p, x, SHELTER_BACK, p.turn));
      for (const [x, z] of SHELTER_STANDING) stops.push(beside(p, x, z, p.turn));
    }
  }
  return { seats, stops };
}

/** A way over a street, from one corner of a block to the nearest corner of the next. */
export interface Crossing {
  /** The block it leads to, as an index in `city.blocks`, and the corner there. */
  readonly block: number;
  readonly corner: number;
  /** Seconds people on foot still have to go, at this moment of the match clock. */
  greenLeft(matchSeconds: number): number;
}

/** Corners as {@link ringOf} counts them: (min, min), (max, min), (max, max), (min, max). */
const EAST: readonly boolean[] = [false, true, true, false];
const SOUTH: readonly boolean[] = [false, false, true, true];

/** The crossings that leave each corner of each block: `[block][corner]`. */
export function crossingsIn(city: CityLayout): readonly (readonly (readonly Crossing[])[])[] {
  const at = new Map(city.blocks.map((b, i) => [`${b.ix},${b.iz}`, i]));
  return city.blocks.map(({ ix, iz }) =>
    [0, 1, 2, 3].map((corner) => {
      const [east, south] = [EAST[corner] as boolean, SOUTH[corner] as boolean];
      const [i, j] = [east ? ix + 1 : ix, south ? iz + 1 : iz];
      const over = (block: number | undefined, to: number, vertical: boolean): Crossing[] => {
        if (block === undefined) return [];
        const phase = phaseOf(i, j, vertical);
        return [
          {
            block,
            corner: to,
            greenLeft: (t) => Math.max(0, GREEN_ENDS - ((((t + phase) % CYCLE) + CYCLE) % CYCLE)),
          },
        ];
      };
      // People go along with the cars beside them: over the north–south street with those going east.
      return [
        ...over(at.get(`${ix + (east ? 1 : -1)},${iz}`), [1, 0, 3, 2][corner] as number, false),
        ...over(at.get(`${ix},${iz + (south ? 1 : -1)}`), [3, 2, 1, 0][corner] as number, true),
      ];
    }),
  );
}
