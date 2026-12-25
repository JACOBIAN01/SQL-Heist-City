import type { Rect } from '@heist/shared';

/** How far a helicopter keeps from a wall (m): half its rotor and a bit. */
const CLEAR = 6.5;

interface Spot {
  x: number;
  z: number;
}

/**
 * Leads the drawn helicopters round tall buildings. The server flies them over a city it knows as
 * low (58.5), so it may send one straight through a tower.
 * The boxes must not touch each other: one per block, with the streets between them.
 */
export class SkyWay {
  private readonly boxes: readonly Rect[];
  private readonly goal: Spot = { x: 0, z: 0 };

  constructor(tall: readonly Rect[] = []) {
    this.boxes = tall.map((r) => ({
      minX: r.minX - CLEAR,
      maxX: r.maxX + CLEAR,
      minZ: r.minZ - CLEAR,
      maxZ: r.maxZ + CLEAR,
    }));
  }

  /** Moves `at` the share `t` of the way to (x, z), sliding along whatever stands between. */
  move(at: Spot, x: number, z: number, t: number): void {
    const { goal } = this;
    goal.x = x;
    goal.z = z;
    for (const b of this.boxes) pushOut(b, goal);
    const step = Math.hypot(goal.x - at.x, goal.z - at.z) * t;
    at.x += (goal.x - at.x) * t;
    at.z += (goal.z - at.z) * t;
    for (const b of this.boxes) {
      const side = pushOut(b, at);
      if (side === 'x') at.z += step * shorterWay(at.z, goal.z, b.minZ, b.maxZ);
      else if (side === 'z') at.x += step * shorterWay(at.x, goal.x, b.minX, b.maxX);
    }
  }
}

/** Puts a spot inside a box on its nearest edge, and says along which axis it was moved. */
function pushOut(b: Rect, p: Spot): 'x' | 'z' | undefined {
  const [left, right, near, far] = [p.x - b.minX, b.maxX - p.x, p.z - b.minZ, b.maxZ - p.z];
  const least = Math.min(left, right, near, far);
  if (least <= 0) return undefined;
  if (least === left) p.x = b.minX;
  else if (least === right) p.x = b.maxX;
  else if (least === near) p.z = b.minZ;
  else p.z = b.maxZ;
  return least === left || least === right ? 'x' : 'z';
}

/** Which way round an edge from `min` to `max` is shorter: 1 or -1. */
const shorterWay = (at: number, to: number, min: number, max: number): number =>
  max - at + Math.abs(max - to) < at - min + Math.abs(to - min) ? 1 : -1;
