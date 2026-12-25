import { ceilingHeight, stairFootprint, type BankLayout, type PlacedBank } from '@heist/shared';
import { BEACONS, CEILING_LAMPS } from '../../render/rooms';

/**
 * Where ceiling lamps go: a grid over every storey, kept off stairwells (their slab has a hole) and
 * off interior walls. Art only, so it is worked out here rather than listed in every layout. The
 * light in the rooms follows the same grid (`roomLight`).
 */
export const ceilingLightSpots = (layout: BankLayout, site: PlacedBank) => {
  const hanging = (layout.furniture ?? []).filter((f) => f.piece === 'Light_Chandelier');
  return spots(layout, site, CEILING_LAMPS.apart).filter(
    (at) =>
      !hanging.some(
        (f) => f.storey === at.storey && Math.hypot(site.x + f.x - at.x, site.z + f.z - at.z) < 1.2,
      ),
  );
};

/** Where the warning lights hang (`BEACONS`), kept off the same places. */
export const beaconSpots = (layout: BankLayout, site: PlacedBank) =>
  spots(layout, site, BEACONS.apart);

export interface CeilingSpot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly storey: number;
}

/** A grid of places on every ceiling, the first half a step from the walls. */
function spots(layout: BankLayout, site: PlacedBank, apart: number): CeilingSpot[] {
  const hw = layout.width / 2;
  const hd = layout.depth / 2;
  const found: CeilingSpot[] = [];
  for (let storey = 0; storey < layout.storeys; storey++) {
    // Stairs arriving on this storey and leaving it both leave holes or headroom to keep clear.
    const stairs = (layout.stairs ?? [])
      .filter((st) => st.storey === storey || st.storey + 1 === storey)
      .map(stairFootprint);
    const walls = layout.floors[storey]?.walls ?? [];
    const y = storey * layout.storeyHeight + ceilingHeight(layout, storey);
    for (let x = -hw + apart / 2; x < hw; x += apart)
      for (let z = -hd + apart / 2; z < hd; z += apart) {
        const nearStairs = stairs.some(
          (f) => x > f.minX - 0.6 && x < f.maxX + 0.6 && z > f.minZ - 0.6 && z < f.maxZ + 0.6,
        );
        const nearWall = walls.some((w) => {
          const minX = Math.min(w.from.x, w.to.x) - 0.6;
          const maxX = Math.max(w.from.x, w.to.x) + 0.6;
          const minZ = Math.min(w.from.z, w.to.z) - 0.6;
          const maxZ = Math.max(w.from.z, w.to.z) + 0.6;
          return x > minX && x < maxX && z > minZ && z < maxZ;
        });
        if (!nearStairs && !nearWall) found.push({ x: site.x + x, y, z: site.z + z, storey });
      }
  }
  return found;
}
