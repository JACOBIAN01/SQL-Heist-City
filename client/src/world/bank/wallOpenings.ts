import {
  compileBankParts,
  placeFurniture,
  type Aabb,
  type BankLayout,
  type PlacedBank,
} from '@heist/shared';

/** The windows in the outside walls (m): from the sill up, and how far the glass sits back. */
export const WINDOW = { width: 1.3, sill: 0.98, height: 1.42, deep: 0.17 } as const;
/** Framed pictures between them. */
export const PICTURE = { width: 0.96, height: 0.66, y: 1.6 } as const;
/** Windows and pictures take turns along a wall at this pitch (m). */
const PITCH = 2;
/** Closer to a wall than this, a thing stands before its window (m). */
const REACH = 0.7;

/** An outside wall from within: where its inner face is, and which way it looks. */
export interface OuterWall {
  /** Points into the bank. */
  readonly n: readonly [x: number, z: number];
  /** Where the inner face crosses the axis it faces along (world). */
  readonly fixed: number;
  readonly alongX: boolean;
  readonly length: number;
  /** The wall's middle along its length (world). */
  readonly mid: number;
}

export interface WallSpot {
  readonly kind: 'window' | 'picture' | 'pilaster';
  readonly storey: number;
  readonly wall: OuterWall;
  /** Its middle along the wall (world x or z). */
  readonly along: number;
}

export function outerWalls(layout: BankLayout, site: PlacedBank): OuterWall[] {
  const hw = layout.width / 2 - 0.2;
  const hd = layout.depth / 2 - 0.2;
  return [
    { n: [0, 1], fixed: site.z - hd, alongX: true, length: layout.width, mid: site.x },
    { n: [0, -1], fixed: site.z + hd, alongX: true, length: layout.width, mid: site.x },
    { n: [1, 0], fixed: site.x - hw, alongX: false, length: layout.depth, mid: site.z },
    { n: [-1, 0], fixed: site.x + hw, alongX: false, length: layout.depth, mid: site.z },
  ];
}

const overlaps = (a: Aabb, b: Aabb) =>
  a.minX < b.maxX &&
  a.maxX > b.minX &&
  a.minY < b.maxY &&
  a.maxY > b.minY &&
  a.minZ < b.maxZ &&
  a.maxZ > b.minZ;

const HALF = { window: WINDOW.width / 2 + 0.2, picture: PICTURE.width / 2 + 0.2, pilaster: 0.3 };
const BAND = {
  window: [WINDOW.sill, WINDOW.sill + WINDOW.height],
  picture: [PICTURE.y - 0.4, PICTURE.y + 0.4],
  pilaster: [0, 2.6],
} as const;

/**
 * Where a bank's outside walls have windows, pictures and, in marble rooms, pilasters: every so many
 * metres, but not behind shelves, in the vault or over a door.
 * Why here: the shell cuts the holes, the decor hangs the pictures, and both must agree.
 */
export function wallSpots(layout: BankLayout, site: PlacedBank): WallSpot[] {
  const parts = compileBankParts(layout, site);
  const things: Aabb[] = [
    ...parts.walls,
    ...parts.blocks,
    ...parts.furniture,
    ...parts.steps,
    ...placeFurniture(layout, site).map((p) => p.bounds),
  ];
  const spots: WallSpot[] = [];
  for (let storey = 0; storey < layout.storeys; storey++)
    for (const wall of outerWalls(layout, site)) {
      const start = -wall.length / 2 + 2.2;
      for (let u = start, j = 0; u < wall.length / 2 - 1.5; u += PITCH / 2, j++) {
        const kind = j % 2 ? 'pilaster' : j % 4 ? 'picture' : 'window';
        const spot: WallSpot = { kind, storey, wall, along: wall.mid + u };
        if (fits(spot, layout, site, things)) spots.push(spot);
      }
    }
  return spots;
}

function fits(
  { kind, storey, wall, along }: WallSpot,
  layout: BankLayout,
  site: PlacedBank,
  things: readonly Aabb[],
): boolean {
  const floor = storey * layout.storeyHeight;
  const half = HALF[kind];
  const [nx, nz] = wall.n;
  const [fromX, toX] = wall.alongX
    ? [along - half, along + half]
    : [wall.fixed, wall.fixed + nx * REACH];
  const [fromZ, toZ] = wall.alongX
    ? [wall.fixed, wall.fixed + nz * REACH]
    : [along - half, along + half];
  const room: Aabb = {
    minX: Math.min(fromX, toX),
    maxX: Math.max(fromX, toX),
    minZ: Math.min(fromZ, toZ),
    maxZ: Math.max(fromZ, toZ),
    minY: floor + BAND[kind][0],
    maxY: floor + BAND[kind][1],
  };
  if (things.some((t) => overlaps(t, room))) return false;
  const lx = (wall.alongX ? along : wall.fixed + nx * 0.3) - site.x;
  const lz = (wall.alongX ? wall.fixed + nz * 0.3 : along) - site.z;
  const last = (layout.rooms ?? []).findLast(
    (r) =>
      r.storey === storey && Math.abs(lx - r.x) <= r.width / 2 && Math.abs(lz - r.z) <= r.depth / 2,
  );
  if (last?.walls === 'steel') return false;
  if (kind === 'pilaster' && last?.walls !== 'marble') return false;
  const { entrance } = layout;
  const byTheDoor = storey === 0 && nz === -1;
  return !(byTheDoor && Math.abs(lx - entrance.x) < entrance.width / 2 + 0.3 + half);
}
