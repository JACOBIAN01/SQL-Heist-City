import type { Rect } from './city/CityLayout';
import type { GameMap } from './map';

/** A wedge to drive up: from the ground at one end of `rect` to `height` at the other. */
export interface Ramp {
  readonly id: string;
  readonly rect: Rect;
  /** The way up, along one axis: (±1, 0) or (0, ±1). */
  readonly dirX: number;
  readonly dirZ: number;
  readonly height: number;
}

/** Hills round three sides of the city; the fourth (+z) is the shore and stays flat. */
export interface Hills {
  /** They begin this far (m) from the middle, on x and on −z. */
  readonly from: number;
  /** How much further out (m) the long slope is done rising, and how high it is then. */
  readonly run: number;
  readonly height: number;
  /** Height of the bumps on it, m. */
  readonly bumps: number;
  /** South of this z there are none; they reach their full height `shoreFade` m north of it. */
  readonly shoreZ: number;
  readonly shoreFade: number;
}

/** What is not flat about a map. */
export interface Ground {
  /** Everything closer to the middle than this (m, on both axes) is flat, at y = 0. */
  readonly flat: number;
  readonly hills: Hills;
  readonly ramps: readonly Ramp[];
}

const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

/** The height of the hills at (x, z), m. */
export function hillAt(h: Hills, x: number, z: number): number {
  const ex = Math.max(0, Math.abs(x) - h.from);
  const ez = Math.max(0, -z - h.from);
  if (ex === 0 && ez === 0) return 0;
  const out = Math.sqrt(ex * ex + ez * ez);
  const shore = smooth((h.shoreZ - z) / h.shoreFade);
  if (shore === 0) return 0;
  const bump = 0.5 + 0.5 * Math.sin(x * 0.052 + 1.3) * Math.cos(z * 0.047 - 0.6);
  return shore * (h.height * smooth(out / h.run) + h.bumps * bump * smooth(out / 24));
}

/** How far up its ramp (x, z) is, as a height; undefined beside it. */
function rampAt(r: Ramp, x: number, z: number): number | undefined {
  const { minX, maxX, minZ, maxZ } = r.rect;
  if (x < minX || x > maxX || z < minZ || z > maxZ) return undefined;
  const t =
    r.dirX !== 0
      ? (r.dirX > 0 ? x - minX : maxX - x) / (maxX - minX)
      : (r.dirZ > 0 ? z - minZ : maxZ - z) / (maxZ - minZ);
  return r.height * t;
}

/**
 * The height of the ground at (x, z). Server and client both stand, drive and shoot on this one
 * function, so what looks like a slope is a slope. The whole city is flat and leaves at the first
 * check, which is where nearly every call comes from.
 */
export function groundAt(map: Pick<GameMap, 'ground'>, x: number, z: number): number {
  const g = map.ground;
  if (!g || (x < g.flat && x > -g.flat && z < g.flat && z > -g.flat)) return 0;
  for (const r of g.ramps) {
    const up = rampAt(r, x, z);
    if (up !== undefined) return up;
  }
  return hillAt(g.hills, x, z);
}

/** Steps (m) a ray is walked in over open country, and how often a crossing is halved to find it. */
const RAY_STEP = 1.5;
const HALVINGS = 6;

/** Where a ray meets ground that is not flat, if it does before `maxDist`. */
export function rayGround(
  map: Pick<GameMap, 'ground'>,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
): number | undefined {
  const g = map.ground;
  if (!g) return undefined;
  const flat = (x: number, z: number) => Math.abs(x) < g.flat && Math.abs(z) < g.flat;
  // Both ends over the (square, so convex) flat middle: the ray never leaves it.
  if (flat(ox, oz) && flat(ox + dx * maxDist, oz + dz * maxDist)) return undefined;
  const under = (t: number) => oy + dy * t < groundAt(map, ox + dx * t, oz + dz * t);
  if (under(0)) return undefined; // started in the ground (a camera on a slope): nothing to say
  for (let t = RAY_STEP; ; t += RAY_STEP) {
    const at = Math.min(t, maxDist);
    if (under(at)) {
      let lo = Math.max(0, at - RAY_STEP);
      let hi = at;
      for (let i = 0; i < HALVINGS; i++) {
        const mid = (lo + hi) / 2;
        if (under(mid)) hi = mid;
        else lo = mid;
      }
      return lo;
    }
    if (at >= maxDist) return undefined;
  }
}
