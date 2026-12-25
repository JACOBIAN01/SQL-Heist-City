import {
  CAR_HULL,
  colliderGridFor,
  type Aabb,
  type CarFootprint,
  type GameMap,
  type MapBox,
  type MapBoxKind,
} from '@heist/shared';
import type { Stuff } from './stuff';

export interface SurfaceHit {
  readonly stuff: Stuff;
  /** It is a car. */
  readonly car?: boolean;
  /** Out of the surface, unit length. */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
}

/** A bullet's end this close (m) to a face hit it; further away, it flew on into the distance. */
const TOUCH = 0.12;
const near: Aabb[] = [];

/** What the server's boxes stand for. */
const MADE_OF: Readonly<Record<MapBoxKind, Stuff>> = {
  wall: 'stone',
  building: 'stone',
  shell: 'brick',
  interior: 'plaster',
  crate: 'wood',
  furniture: 'wood',
  step: 'stone',
  cover: 'stone',
  kerb: 'stone',
  ramp: 'stone',
};

/** What a bullet that ended at this point ran into, by the server's boxes; undefined for thin air. */
export function surfaceAt(
  map: GameMap,
  cars: Iterable<CarFootprint>,
  x: number,
  y: number,
  z: number,
): SurfaceHit | undefined {
  for (const { state, spec } of cars) {
    const dx = x - state.x;
    const dz = z - state.z;
    if (y > CAR_HULL.top + TOUCH || dx * dx + dz * dz > spec.length * spec.length) continue;
    const fx = -Math.sin(state.yaw);
    const fz = -Math.cos(state.yaw);
    const along = Math.abs(dx * fx + dz * fz) - spec.length / 2;
    const across = Math.abs(dx * -fz + dz * fx) - spec.width / 2;
    if (along > TOUCH || across > TOUCH) continue;
    const d = Math.hypot(dx, dz) || 1;
    return { stuff: 'metal', car: true, nx: dx / d, ny: 0, nz: dz / d };
  }
  if (y < TOUCH / 2) return { stuff: 'tar', nx: 0, ny: 1, nz: 0 };
  const n = colliderGridFor(map).query(x - TOUCH, z - TOUCH, x + TOUCH, z + TOUCH, near);
  let best = TOUCH;
  let hit: SurfaceHit | undefined;
  for (let i = 0; i < n; i++) {
    const b = near[i] as Aabb;
    if (x < b.minX - TOUCH || x > b.maxX + TOUCH || z < b.minZ - TOUCH || z > b.maxZ + TOUCH)
      continue;
    if (y < b.minY - TOUCH || y > b.maxY + TOUCH) continue;
    const faces: readonly (readonly [number, number, number, number])[] = [
      [Math.abs(x - b.minX), -1, 0, 0],
      [Math.abs(x - b.maxX), 1, 0, 0],
      [Math.abs(z - b.minZ), 0, 0, -1],
      [Math.abs(z - b.maxZ), 0, 0, 1],
      [Math.abs(y - b.maxY), 0, 1, 0],
      [Math.abs(y - b.minY), 0, -1, 0],
    ];
    for (const [d, nx, ny, nz] of faces)
      if (d < best) {
        best = d;
        hit = { stuff: MADE_OF[(b as MapBox).kind], nx, ny, nz };
      }
  }
  return hit;
}
