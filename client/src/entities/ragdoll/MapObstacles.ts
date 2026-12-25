import type { Vector3 } from 'three';
import { colliderGridFor, groundAt, type Aabb, type GameMap } from '@heist/shared';
import type { RagdollWorld } from './Ragdoll';

/** Boxes this near (m) the middle of a body can be touched by it. */
const REACH = 1.6;
/** A top this far (m) above a point's middle still holds it up; higher, and the box is a wall. */
const STEP_UP = 0.12;

/**
 * The map as a falling body meets it: the same boxes the server stands people on.
 * Pattern: Adapter — Why: the physics knows only "floor" and "wall", so it can be tested without a city.
 */
export class MapObstacles implements RagdollWorld {
  private readonly near: Aabb[] = [];

  /** `map` is a function because an opened vault door changes the map. */
  constructor(private readonly map: () => GameMap) {}

  gather({ x, z }: Vector3): void {
    colliderGridFor(this.map()).query(x - REACH, z - REACH, x + REACH, z + REACH, this.near);
  }

  floorAt(x: number, y: number, z: number): number {
    let floor = groundAt(this.map(), x, z);
    for (const b of this.near)
      if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ)
        if (b.maxY <= y + STEP_UP && b.maxY > floor) floor = b.maxY;
    return floor;
  }

  pushOut(p: Vector3, r: number): void {
    for (const b of this.near) {
      if (b.maxY <= p.y + STEP_UP || b.minY >= p.y + r) continue;
      const left = p.x - (b.minX - r);
      const right = b.maxX + r - p.x;
      const back = p.z - (b.minZ - r);
      const front = b.maxZ + r - p.z;
      if (left <= 0 || right <= 0 || back <= 0 || front <= 0) continue;
      const least = Math.min(left, right, back, front);
      if (least === left) p.x -= left;
      else if (least === right) p.x += right;
      else if (least === back) p.z -= back;
      else p.z += front;
    }
  }
}
