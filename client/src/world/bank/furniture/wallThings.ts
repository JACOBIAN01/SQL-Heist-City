import { placeFurniture, type BankLayout, type PlacedBank } from '@heist/shared';
import { PICTURE, outerWalls, wallSpots } from '../wallOpenings';
import { ScanSet, type Scan } from './furnishings';

/** How large each picture hangs, and how high its middle is above its own foot (m, unscaled). */
const HUNG: readonly { scan: Scan; size: number; half: number }[] = [
  { scan: 'paintingWide', size: 1.5, half: 0.23 },
  { scan: 'paintingTall', size: 1.12, half: 0.385 },
  { scan: 'photograph', size: 1.25, half: 0.25 },
  { scan: 'oval', size: 1.35, half: 0.25 },
];
/** Every so many pictures, something else has their place. */
const CLOCK_EVERY = 6;
const TALL_CLOCK_AT = 2;

/**
 * What hangs on and stands against the outside walls: paintings, clocks, and the cameras that
 * watch every corner. Art only; nothing here is ever in the way.
 */
export function wallThings(layout: BankLayout, site: PlacedBank, only: number): ScanSet {
  const set = new ScanSet();
  const h = layout.storeyHeight;
  // Every storey starts at another picture.
  let n = only * 5;
  let tall = false;
  const things = placeFurniture(layout, site);
  for (const { kind, storey, wall, along } of wallSpots(layout, site)) {
    if (kind !== 'picture' || storey !== only) continue;
    const [nx, nz] = wall.n;
    const yaw = Math.atan2(nx, nz);
    const at = (out: number) =>
      wall.alongX
        ? ([along, wall.fixed + nz * out] as const)
        : ([wall.fixed + nx * out, along] as const);
    const i = n++;
    if (i % CLOCK_EVERY === TALL_CLOCK_AT && !tall) {
      const [x, z] = at(0.3);
      const free = things.every(
        ({ storey: s, bounds: b }) =>
          s !== storey ||
          x < b.minX - 0.5 ||
          x > b.maxX + 0.5 ||
          z < b.minZ - 0.5 ||
          z > b.maxZ + 0.5,
      );
      if (free) {
        tall = true;
        set.add('tallClock', x, storey * h, z, yaw);
        continue;
      }
    }
    if (i % CLOCK_EVERY === CLOCK_EVERY - 1) {
      const [x, z] = at(0.03);
      set.add('clock', x, storey * h + 1.75, z, yaw, 1.3);
      continue;
    }
    const { scan, size, half } = HUNG[i % HUNG.length] as (typeof HUNG)[number];
    const [x, z] = at(0.05);
    set.add(scan, x, storey * h + PICTURE.y - half * size, z, yaw, size);
  }
  // A camera in two opposite corners of every storey, looking across it and down.
  const [back, front, west, east] = outerWalls(layout, site);
  if (!back || !front || !west || !east) return set;
  for (const [x, z, sx, sz] of [
    [west.fixed + 0.35, back.fixed + 0.35, 1, 1],
    [east.fixed - 0.35, front.fixed - 0.35, -1, -1],
  ] as const)
    set.add('camera', x, only * h + 2.2, z, Math.atan2(sx, sz), 1, 0.35);
  return set;
}
