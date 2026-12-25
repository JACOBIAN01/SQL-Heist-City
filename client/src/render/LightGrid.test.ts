import { describe, expect, it } from 'vitest';
import { ALL_ROUND, LightGrid, type StreetLight } from './LightGrid';

const lamp = (x: number, z: number, over: Partial<StreetLight> = {}): StreetLight => ({
  ...ALL_ROUND,
  x,
  y: 5,
  z,
  reach: 10,
  r: 1,
  g: 1,
  b: 1,
  mains: true,
  ...over,
});

describe('LightGrid', () => {
  it('puts a light in every square it reaches and in no other', () => {
    const grid = new LightGrid();
    grid.begin(100, -300);
    grid.add(lamp(104, -300));
    grid.end();
    expect(grid.at(104, -300)).toEqual([0]);
    expect(grid.at(112, -300)).toEqual([0]);
    expect(grid.at(130, -300)).toEqual([]);
    expect(grid.size).toBe(1);
  });

  it('leaves out what is far from you', () => {
    const grid = new LightGrid();
    grid.begin(0, 0);
    grid.add(lamp(900, 0));
    expect(grid.size).toBe(0);
  });

  it('keeps the strongest where too many shine', () => {
    const grid = new LightGrid();
    grid.begin(0, 0);
    for (let i = 0; i < 12; i++) grid.add(lamp(4, 4, { r: 5 }));
    grid.add(lamp(4, 4, { r: 0.1 }));
    grid.add(lamp(4, 4, { r: 50 }));
    const kept = grid.at(4, 4);
    expect(kept).toHaveLength(12);
    expect(kept).toContain(13);
    expect(kept).not.toContain(12);
  });

  it('keeps a beam out of the squares behind it', () => {
    const grid = new LightGrid();
    grid.begin(0, 0);
    grid.add(lamp(4, 4, { reach: 30, dx: 1, dy: 0, dz: 0, edge: 0.8, core: 0.95 }));
    expect(grid.at(20, 4)).toEqual([0]);
    expect(grid.at(-12, 4)).toEqual([]);
  });

  it('starts empty every frame', () => {
    const grid = new LightGrid();
    grid.begin(0, 0);
    grid.add(lamp(4, 4));
    grid.begin(0, 0);
    expect(grid.at(4, 4)).toEqual([]);
  });
});
