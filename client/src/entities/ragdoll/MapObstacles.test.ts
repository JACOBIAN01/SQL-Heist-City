import { Vector3 } from 'three';
import { TEST_MAP } from '@heist/shared';
import { describe, expect, it } from 'vitest';
import { MapObstacles } from './MapObstacles';

describe('MapObstacles', () => {
  const map = TEST_MAP;
  const wall = map.boxes.find((b) => b.maxY - b.minY > 1.5 && b.minY < 0.1);
  if (!wall) throw new Error('the test map has a wall');
  const world = new MapObstacles(() => map);

  it('puts a point that is inside a wall back outside it', () => {
    const p = new Vector3(wall.minX + 0.05, 0.6, (wall.minZ + wall.maxZ) / 2);
    world.gather(p);
    world.pushOut(p, 0.1);
    const inside = p.x > wall.minX && p.x < wall.maxX && p.z > wall.minZ && p.z < wall.maxZ;
    expect(inside).toBe(false);
  });

  it('holds a point up on whatever it is above', () => {
    const [x, z] = [(wall.minX + wall.maxX) / 2, (wall.minZ + wall.maxZ) / 2];
    world.gather(new Vector3(x, 0, z));
    expect(world.floorAt(x, wall.maxY + 0.3, z)).toBeGreaterThanOrEqual(wall.maxY);
    expect(world.floorAt(x, 0.3, z)).toBeLessThan(wall.maxY);
  });
});
