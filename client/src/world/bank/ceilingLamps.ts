import { ceilingHeight, stairFootprint, type BankLayout, type PlacedBank } from '@heist/shared';
import { CEILING_LAMPS } from '../../render/rooms';

/**
 * Where ceiling lamps go: a grid over every storey, kept off stairwells (their slab has a hole) and
 * off interior walls. Art only, so it is worked out here rather than listed in every layout. The
 * light in the rooms follows the same grid (`roomLight`).
 */
export function ceilingLightSpots(
  layout: BankLayout,
  site: PlacedBank,
): { x: number; y: number; z: number; storey: number }[] {
  const hw = layout.width / 2;
  const hd = layout.depth / 2;
  const spots: { x: number; y: number; z: number; storey: number }[] = [];
  const hanging = (layout.furniture ?? []).filter((f) => f.piece === 'Light_Chandelier');
  for (let storey = 0; storey < layout.storeys; storey++) {
    // Stairs arriving on this storey and leaving it both leave holes or headroom to keep clear.
    const stairs = (layout.stairs ?? [])
      .filter((st) => st.storey === storey || st.storey + 1 === storey)
      .map(stairFootprint);
    const walls = layout.floors[storey]?.walls ?? [];
    const y = storey * layout.storeyHeight + ceilingHeight(layout, storey);
    for (let x = -hw + CEILING_LAMPS.apart / 2; x < hw; x += CEILING_LAMPS.apart)
      for (let z = -hd + CEILING_LAMPS.apart / 2; z < hd; z += CEILING_LAMPS.apart) {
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
        const chandelier = hanging.some(
          (f) => f.storey === storey && Math.hypot(f.x - x, f.z - z) < 1.2,
        );
        if (!nearStairs && !nearWall && !chandelier)
          spots.push({ x: site.x + x, y, z: site.z + z, storey });
      }
  }
  return spots;
}
