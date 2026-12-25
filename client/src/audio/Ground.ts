import {
  BANK_LAYOUTS,
  colliderGridFor,
  type Aabb,
  type FloorFinish,
  type GameMap,
  type MapBox,
} from '@heist/shared';
import { surfaceAt as landAt } from '../world/outskirts/terrain';
import type { Point } from './AudioEngine';
import type { StepSurface } from './synth';

/** How close (m) the feet must be to a box's top to be standing on it. */
const ON_TOP = 0.08;
/** Bank floors, as shoes know them. */
const FLOORS: Readonly<Record<FloorFinish, StepSurface>> = {
  marble: 'tile',
  tile: 'tile',
  steel: 'metal',
  wood: 'wood',
  carpet: 'carpet',
};

/** What the city's ground and floors are made of, for footsteps and for echoes. */
export class Ground {
  private readonly near: Aabb[] = [];

  constructor(private readonly map: GameMap) {}

  /** The floor of the bank room a place is in; undefined out of doors. */
  floorAt({ x, y, z }: Point): FloorFinish | undefined {
    for (const bank of this.map.banks ?? []) {
      const layout = BANK_LAYOUTS.get(bank.tier);
      if (!layout) continue;
      const [lx, lz] = [x - bank.x, z - bank.z];
      if (Math.abs(lx) > layout.width / 2 || Math.abs(lz) > layout.depth / 2) continue;
      const storey = Math.floor((y + ON_TOP) / layout.storeyHeight);
      if (storey >= layout.storeys) return undefined;
      // Later rooms win: a small room in a big one.
      const room = layout.rooms?.findLast(
        (r) =>
          r.storey === storey &&
          Math.abs(lx - r.x) <= r.width / 2 &&
          Math.abs(lz - r.z) <= r.depth / 2,
      );
      return room?.floor ?? (storey === 0 ? 'marble' : 'carpet');
    }
    return undefined;
  }

  /** What a body standing at (x, y, z) has under its feet. */
  surfaceAt(x: number, y: number, z: number): StepSurface {
    const n = y < ON_TOP ? 0 : colliderGridFor(this.map).query(x, z, x, z, this.near);
    for (let i = 0; i < n; i++) {
      const b = this.near[i] as MapBox;
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (Math.abs(b.maxY - y) > ON_TOP) continue;
      if (b.kind === 'crate' || b.kind === 'cover') return 'metal';
      if (b.kind === 'step') return 'tile';
      if (b.kind === 'interior' || b.kind === 'building') return this.indoors(x, y, z) ?? 'tile';
      return 'concrete';
    }
    return this.indoors(x, y, z) ?? this.outdoors(x, z);
  }

  /** How far out of town a place is: 0 among the houses, 1 well out in the country. */
  countryAt(x: number, z: number): number {
    const city = this.map.city;
    if (!city?.outskirts) return 0;
    const out = Math.max(Math.abs(x), Math.abs(z)) - city.halfSize;
    return Math.max(0, Math.min(1, out / 45));
  }

  private indoors(x: number, y: number, z: number): StepSurface | undefined {
    const floor = this.floorAt({ x, y, z });
    return floor && FLOORS[floor];
  }

  private outdoors(x: number, z: number): StepSurface {
    const city = this.map.city;
    const o = city?.outskirts;
    if (!o || Math.max(Math.abs(x), Math.abs(z)) <= city.halfSize) return 'concrete';
    const { pier } = o;
    if (x > pier.minX && x < pier.maxX && z > pier.minZ && z < pier.maxZ) return 'wood';
    const land = landAt(city, o, x, z);
    return land === 'land' || land === 'sand' ? 'grass' : 'concrete';
  }
}
