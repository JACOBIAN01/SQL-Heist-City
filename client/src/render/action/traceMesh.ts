import type { BufferGeometry } from 'three';
import type { Vec3 } from '@heist/shared';

export interface MeshHit {
  /** How far along the ray (m). */
  readonly far: number;
  /** Its first corner, in the index. */
  readonly corner: number;
  /** Out of the triangle, unit length. */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
}

/**
 * The first triangle a short ray runs into from its front, looking only at `count` corners of the
 * index from `first` on.
 * Why not three.js' Raycaster: it makes a few objects for every triangle it tests. Nearly all of
 * them are nowhere near, and this passes those over with a comparison or two.
 */
export function traceMesh(
  geometry: BufferGeometry,
  from: Vec3,
  way: Vec3,
  reach: number,
  first = 0,
  count = Infinity,
): MeshHit | undefined {
  const at = geometry.getAttribute('position').array;
  const index = geometry.index?.array;
  if (!index) return undefined;
  const [ox, oy, oz] = [from.x, from.y, from.z];
  const [dx, dy, dz] = [way.x, way.y, way.z];
  const [ex, ey, ez] = [ox + dx * reach, oy + dy * reach, oz + dz * reach];
  const [lowX, highX] = [Math.min(ox, ex), Math.max(ox, ex)];
  const [lowY, highY] = [Math.min(oy, ey), Math.max(oy, ey)];
  const [lowZ, highZ] = [Math.min(oz, ez), Math.max(oz, ez)];
  let best = reach;
  let hit: MeshHit | undefined;
  const end = Math.min(index.length, first + count);
  for (let i = first; i + 2 < end; i += 3) {
    const a = (index[i] as number) * 3;
    const b = (index[i + 1] as number) * 3;
    const c = (index[i + 2] as number) * 3;
    const ay = at[a + 1] as number;
    const by = at[b + 1] as number;
    const cy = at[c + 1] as number;
    if ((ay < lowY && by < lowY && cy < lowY) || (ay > highY && by > highY && cy > highY)) continue;
    const ax = at[a] as number;
    const bx = at[b] as number;
    const cx = at[c] as number;
    if ((ax < lowX && bx < lowX && cx < lowX) || (ax > highX && bx > highX && cx > highX)) continue;
    const az = at[a + 2] as number;
    const bz = at[b + 2] as number;
    const cz = at[c + 2] as number;
    if ((az < lowZ && bz < lowZ && cz < lowZ) || (az > highZ && bz > highZ && cz > highZ)) continue;
    // Möller and Trumbore: where the ray crosses the triangle, in its own two directions.
    const [ux, uy, uz] = [bx - ax, by - ay, bz - az];
    const [vx, vy, vz] = [cx - ax, cy - ay, cz - az];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const facing = -(dx * nx + dy * ny + dz * nz);
    if (facing <= 1e-12) continue;
    const [wx, wy, wz] = [ox - ax, oy - ay, oz - az];
    const far = (wx * nx + wy * ny + wz * nz) / facing;
    if (far < 0 || far >= best) continue;
    const qx = wy * dz - wz * dy;
    const qy = wz * dx - wx * dz;
    const qz = wx * dy - wy * dx;
    const u = (vx * qx + vy * qy + vz * qz) / facing;
    const v = -(ux * qx + uy * qy + uz * qz) / facing;
    if (u < 0 || v < 0 || u + v > 1) continue;
    best = far;
    const long = Math.hypot(nx, ny, nz);
    hit = { far, corner: i, nx: nx / long, ny: ny / long, nz: nz / long };
  }
  return hit;
}
