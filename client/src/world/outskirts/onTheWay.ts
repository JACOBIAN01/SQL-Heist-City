import type { Ramp } from '@heist/shared';

const BEFORE = 14;
const AFTER = 46;
const BESIDE = 2;

/** Whether (x, z) is on a ramp, on the run up to it, or where a jump off it comes down. */
export function onTheWay({ rect, dirX, dirZ }: Ramp, x: number, z: number): boolean {
  const low = (d: number) => (d > 0 ? BEFORE : d < 0 ? AFTER : BESIDE);
  const high = (d: number) => (d > 0 ? AFTER : d < 0 ? BEFORE : BESIDE);
  return (
    x > rect.minX - low(dirX) &&
    x < rect.maxX + high(dirX) &&
    z > rect.minZ - low(dirZ) &&
    z < rect.maxZ + high(dirZ)
  );
}
