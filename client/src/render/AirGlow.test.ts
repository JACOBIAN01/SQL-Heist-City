import { describe, expect, it } from 'vitest';
import { AirGlow, airLight } from './AirGlow';
import { ALL_ROUND, LightGrid } from './LightGrid';

describe('AirGlow', () => {
  it('has one square per light, and none by day', () => {
    const grid = new LightGrid();
    const glow = new AirGlow(grid);
    grid.begin(0, 0);
    grid.end();
    glow.update();
    expect(glow.mesh.visible).toBe(false);
    grid.begin(0, 0);
    for (const x of [1, 9])
      grid.add({ ...ALL_ROUND, x, y: 5, z: 0, reach: 10, r: 1, g: 1, b: 1, mains: true });
    grid.end();
    glow.update();
    expect(glow.mesh.visible).toBe(true);
    expect(glow.mesh.geometry.instanceCount).toBe(2);
  });

  it('shines more the thicker the air', () => {
    expect(airLight(120)).toBeGreaterThan(airLight(1000) * 3);
    expect(airLight(0)).toBeLessThan(0.02);
  });
});
