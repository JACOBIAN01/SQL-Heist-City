import { describe, expect, it } from 'vitest';
import { Scene } from 'three';
import { StreetEffects } from '../StreetEffects';
import { ALL_ROUND, type StreetLight } from '../LightGrid';
import { Flashes } from './Flashes';
import { Puffs, type Puff } from './Puffs';
import { Sparks } from './Sparks';

const PUFF: Puff = {
  x: 0,
  y: 1,
  z: 0,
  vx: 0,
  vy: 1,
  vz: 0,
  life: 1,
  size: 1,
  grow: 3,
  color: 0xffffff,
  alpha: 1,
};
/** The numbers of the puffs as they are drawn, one row each. */
const rows = (p: Puffs): number[][] => {
  const all = p.mesh.geometry.getAttribute('aAt') as unknown as { data: { array: Float32Array } };
  return Array.from({ length: p.count }, (_, i) => [
    ...all.data.array.subarray(i * 12, i * 12 + 12),
  ]);
};

describe('Puffs (62.1)', () => {
  it('swell, cool, drift and end, and never grow past the pool', () => {
    const p = new Puffs(new Scene(), 8);
    for (let i = 0; i < 20; i++) p.add({ ...PUFF, heat: 1, cools: 0.5 });
    p.update(0.1);
    expect(p.count).toBe(8);
    expect(p.mesh.visible).toBe(true);
    const young = rows(p)[0] as number[];
    p.update(0.5);
    const old = rows(p)[0] as number[];
    expect(old[3]).toBeGreaterThan(young[3] as number); // wider
    expect(old[10]).toBeLessThan((young[10] as number) / 2); // cooler
    expect(old[1]).toBeCloseTo(1.6);
    p.update(0.5);
    expect(p.count).toBe(0);
    expect(p.mesh.visible).toBe(false);
  });

  it('are drawn from the farthest to the nearest', () => {
    const p = new Puffs(new Scene(), 8);
    for (const x of [3, 9, 1, 6]) p.add({ ...PUFF, x });
    p.update(0.01, { x: 0, y: 1, z: 0 });
    expect(rows(p).map((r) => r[0])).toEqual([9, 6, 3, 1]);
  });

  it('are slowed by the air', () => {
    const p = new Puffs(new Scene(), 2);
    p.add({ ...PUFF, vx: 10, vy: 0, life: 9, drag: 4 });
    for (let i = 0; i < 180; i++) p.update(1 / 60);
    expect(rows(p)[0]?.[0]).toBeGreaterThan(2);
    expect(rows(p)[0]?.[0]).toBeLessThan(2.6);
  });
});

describe('Sparks', () => {
  it('fall in a bow, bounce on what is under them and burn out', () => {
    const s = new Sparks(new Scene(), 4);
    s.add({ x: 0, y: 3, z: 0, vx: 2, vy: 0, vz: 0, life: 2 }, 2);
    const heights: number[] = [];
    for (let i = 0; i < 60; i++) {
      s.update(1 / 60);
      const at = s.mesh.geometry.getAttribute('aAt') as unknown as {
        data: { array: Float32Array };
      };
      heights.push(at.data.array[1] as number);
    }
    expect(Math.min(...heights)).toBeGreaterThan(2);
    const low = heights.indexOf(Math.min(...heights));
    expect(Math.max(...heights.slice(low))).toBeGreaterThan(2.03);
    for (let i = 0; i < 70; i++) s.update(1 / 60);
    expect(s.count).toBe(0);
  });
});

describe('Flashes', () => {
  it('shine less and less, and then not at all', () => {
    const f = new Flashes();
    f.add(1, 2, 3, 100, 20, 0.4);
    const seen: StreetLight[] = [];
    const grid = { add: (l: StreetLight) => void seen.push({ ...l }) };
    f.shine(grid);
    f.update(0.2);
    f.shine(grid);
    f.update(0.3);
    f.shine(grid);
    expect(seen).toHaveLength(2);
    expect(seen[0]).toMatchObject({ x: 1, y: 2, z: 3, reach: 20, r: 100, mains: false });
    expect(seen[1]?.r).toBeCloseTo(25);
    expect(seen[0]?.edge).toBeLessThan(ALL_ROUND.edge);
  });
});

describe('StreetEffects', () => {
  it('make an explosion of fire, smoke, sparks and light', () => {
    const street = new StreetEffects(new Scene(), () => 0.5);
    street.explosion(0, 0, 0);
    street.update(0.02);
    expect(street.smoke.count).toBeGreaterThan(80);
    expect(street.hot.count).toBeGreaterThan(80);
    expect(street.flashes.count).toBeGreaterThan(1);
    for (let i = 0; i < 120; i++) street.update(0.1);
    expect([street.smoke.count, street.hot.count, street.flashes.count]).toEqual([0, 0, 0]);
  });
});
