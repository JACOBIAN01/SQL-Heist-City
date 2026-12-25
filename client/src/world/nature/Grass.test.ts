import { DataUtils } from 'three';
import { describe, expect, it } from 'vitest';
import { mapById, type CityLayout } from '@heist/shared';
import { BEYOND, landHeight } from '../outskirts/terrain';
import { Grass, growthMap, TUFTS } from './Grass';

const city = mapById('city')?.city as CityLayout;
const o = city.outskirts;
if (!o) throw new Error('no country');

describe('Grass', () => {
  const SIZE = 512;
  const map = growthMap(city, o, SIZE);
  const far = o.halfSize + BEYOND;
  const at = (x: number, z: number) => {
    const dot = (v: number) => Math.min(SIZE - 1, Math.floor(((v + far) / (2 * far)) * SIZE));
    const i = (dot(z) * SIZE + dot(x)) * 2;
    return {
      high: DataUtils.fromHalfFloat(map[i] ?? 0),
      grows: DataUtils.fromHalfFloat(map[i + 1] ?? 0),
    };
  };

  it('grows on the hills, not in the city, on the highway or on the beach', () => {
    expect(at(0, 0).grows).toBe(0);
    expect(at(0, o.waterZ - 5).grows).toBe(0);
    expect(at(0, o.waterZ + 40).grows).toBe(0);
    expect(at(-o.halfSize + 5, 0).grows).toBe(1);
    let grown = 0;
    for (let i = 1; i < map.length; i += 2) if (map[i]) grown++;
    expect(grown / (SIZE * SIZE)).toBeGreaterThan(0.2);
  });

  it('knows how high the hills are, to a hand', () => {
    for (const [x, z] of [
      [-250, -100],
      [240, -200],
      [30, -270],
    ] as const)
      expect(Math.abs(at(x, z).high - landHeight(o, x, z))).toBeLessThan(0.6);
  });

  it('is one draw call, and none in the middle of the city', () => {
    const grass = new Grass(city, o);
    expect(grass.mesh.geometry.instanceCount).toBe(TUFTS);
    expect(((grass.mesh.geometry.index?.count ?? 0) / 3) * TUFTS).toBeLessThan(900_000);
    grass.update({ x: 0, z: 0 });
    expect(grass.mesh.visible).toBe(false);
    grass.update({ x: -230, z: 0 });
    expect(grass.mesh.visible).toBe(true);
  });
});
