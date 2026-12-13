import type { CitySettings } from '../../config/city';
import type { Ground, Ramp } from '../ground';
import { box, type MapBox, type SpawnPoint } from '../map';
import type { Rect } from './CityLayout';

/**
 * What lies round the city (Phase 47): a strip of grass, a highway ring every street runs out to,
 * hills on three sides and the sea on the fourth (+z), with ramps here and there.
 */
export interface OutskirtsLayout {
  /** Edge of the world, m from the middle. */
  readonly halfSize: number;
  /** Centre line of the highway, m from the middle on every side. */
  readonly road: number;
  readonly roadWidth: number;
  /** Where the sand begins (z), and where the sea does. */
  readonly sandZ: number;
  readonly waterZ: number;
  /** A wooden pier out over the water. */
  readonly pier: Rect;
  readonly ground: Ground;
}

/** Grass between the last street and the highway; the highway; the walk by the sea; the sand, m. */
const VERGE = 28;
const ROAD_WIDTH = 20;
const PROMENADE = 14;
const SAND = 22;
/** The pier: half its width, and how far out it goes. */
const PIER_HALF = 5;
const PIER_LENGTH = 34;
/** Flat ground beside the highway before the hills begin, m. */
const SHOULDER = 8;

/** A ramp's size, m: three car widths, and a slope a car takes at full speed. */
const RAMP = { length: 12, width: 6, height: 3.4 } as const;

/** The outskirts of a city whose streets end at ±`city`; none when the settings say so. */
export function planOutskirts(
  s: CitySettings,
  city: number,
  streetLines: readonly number[],
): OutskirtsLayout | undefined {
  if (s.outskirts === 0) return undefined;
  const road = city + VERGE + ROAD_WIDTH / 2;
  const outer = road + ROAD_WIDTH / 2;
  const sandZ = outer + PROMENADE;
  const waterZ = sandZ + SAND;
  const pierX = streetLines[Math.ceil(streetLines.length / 2)] ?? 0;
  return {
    halfSize: city + s.outskirts,
    road,
    roadWidth: ROAD_WIDTH,
    sandZ,
    waterZ,
    pier: {
      minX: pierX - PIER_HALF,
      maxX: pierX + PIER_HALF,
      minZ: waterZ,
      maxZ: waterZ + PIER_LENGTH,
    },
    ground: {
      flat: city,
      hills: {
        from: outer + SHOULDER,
        run: 52,
        height: 11,
        bumps: 3.5,
        shoreZ: city + VERGE,
        shoreFade: 70,
      },
      ramps: ramps(city, outer, sandZ, streetLines),
    },
  };
}

/** One on each side of the city's grass, two at the foot of the hills, two on the beach. */
function ramps(
  city: number,
  outer: number,
  sandZ: number,
  lines: readonly number[],
): readonly Ramp[] {
  const verge = city + VERGE / 2;
  // Just past a street's end, with the rest of the grass up to the next one to land on.
  const start = (lines[1] ?? 0) + 8;
  const mid = (a: number, b: number) => (a + b) / 2;
  const links = [mid(lines[2] ?? 0, lines[3] ?? 0), mid(lines[3] ?? 0, lines[4] ?? 0)] as const;
  return [
    along('north', start, -verge, 1, 0),
    along('south', -start, verge, -1, 0),
    along('west', -verge, -start, 0, -1),
    along('east', verge, start, 0, 1),
    along('north-hill', links[0], -outer - 1, 0, -1),
    along('west-hill', -outer - 1, links[1], -1, 0),
    along('beach-east', -70, sandZ + SAND / 2, 1, 0),
    along('beach-west', 130, sandZ + SAND / 2, -1, 0),
  ];
}

/** A ramp whose low end is centred on (x, z), going up along (dx, dz). */
function along(id: string, x: number, z: number, dx: number, dz: number): Ramp {
  const half = RAMP.width / 2;
  const rect: Rect =
    dx !== 0
      ? {
          minX: Math.min(x, x + dx * RAMP.length),
          maxX: Math.max(x, x + dx * RAMP.length),
          minZ: z - half,
          maxZ: z + half,
        }
      : {
          minX: x - half,
          maxX: x + half,
          minZ: Math.min(z, z + dz * RAMP.length),
          maxZ: Math.max(z, z + dz * RAMP.length),
        };
  return { id: `ramp-${id}`, rect, dirX: dx, dirZ: dz, height: RAMP.height };
}

/** Pieces a ramp's inside is made of, and how far (m) they stay under its surface. */
const SLICES = 8;
const UNDER_SURFACE = 0.28;
/** The edge of the world is out of reach whatever somebody jumps off. */
const EDGE_HEIGHT = 60;

/** What is solid out there: the edge of the world, and the sides and backs of the ramps. */
export function outskirtsBoxes(o: OutskirtsLayout): MapBox[] {
  const h = o.halfSize;
  const { pier, waterZ } = o;
  const wall = (minX: number, maxX: number, minZ: number, maxZ: number): MapBox =>
    box('wall', (minX + maxX) / 2, (minZ + maxZ) / 2, maxX - minX, EDGE_HEIGHT, maxZ - minZ);
  const out = [
    wall(-h - 1, h + 1, -h - 1, -h),
    wall(-h - 1, -h, -h, waterZ + 1),
    wall(h, h + 1, -h, waterZ + 1),
    // The waterline, open where the pier leaves the beach.
    wall(-h, pier.minX, waterZ, waterZ + 1),
    wall(pier.maxX, h, waterZ, waterZ + 1),
    wall(pier.minX - 1, pier.minX, waterZ + 1, pier.maxZ + 1),
    wall(pier.maxX, pier.maxX + 1, waterZ + 1, pier.maxZ + 1),
    wall(pier.minX, pier.maxX, pier.maxZ, pier.maxZ + 1),
  ];
  for (const r of o.ground.ramps)
    for (let k = 0; k < SLICES; k++) {
      const top = (r.height * k) / SLICES - UNDER_SURFACE;
      if (top <= 0) continue;
      const from = k / SLICES;
      const { minX, maxX, minZ, maxZ } = r.rect;
      const cut = (lo: number, hi: number, dir: number): readonly [number, number] =>
        dir > 0
          ? [lo + (hi - lo) * from, lo + ((hi - lo) * (k + 1)) / SLICES]
          : [hi - ((hi - lo) * (k + 1)) / SLICES, hi - (hi - lo) * from];
      const [x0, x1] = r.dirX !== 0 ? cut(minX, maxX, r.dirX) : [minX, maxX];
      const [z0, z1] = r.dirZ !== 0 ? cut(minZ, maxZ, r.dirZ) : [minZ, maxZ];
      out.push(box('ramp', (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, top, z1 - z0));
    }
  return out;
}

/** Places along the highway where a police car can join it, one per side between two streets. */
export function highwaySpots(
  o: OutskirtsLayout,
  streetLines: readonly number[],
): readonly SpawnPoint[] {
  const out: SpawnPoint[] = [];
  for (let k = 0; k + 1 < streetLines.length; k++) {
    const at = ((streetLines[k] ?? 0) + (streetLines[k + 1] ?? 0)) / 2;
    out.push(
      { x: at, z: -o.road, yaw: Math.PI / 2 },
      { x: at, z: o.road, yaw: -Math.PI / 2 },
      { x: -o.road, z: at, yaw: 0 },
      { x: o.road, z: at, yaw: Math.PI },
    );
  }
  return out;
}

/** The centre lines of every road there is to drive, the highway's included. */
export function roadLines(city: {
  readonly streetLinesX: readonly number[];
  readonly streetLinesZ: readonly number[];
  readonly outskirts?: OutskirtsLayout;
}): { readonly x: readonly number[]; readonly z: readonly number[] } {
  const { outskirts: o, streetLinesX: x, streetLinesZ: z } = city;
  return o ? { x: [-o.road, ...x, o.road], z: [-o.road, ...z, o.road] } : { x, z };
}
