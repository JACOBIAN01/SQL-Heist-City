import { describe, expect, it } from 'vitest';
import { BANK_LAYOUTS, mapById } from '@heist/shared';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { testSkins } from './building/testSkins';
import { createCityArt, type CityParts } from './CityRenderer';

const city = mapById('city')?.city;
if (!city) throw new Error('no city');
const parts: CityParts = { skins: testSkins(), material: new MeshStandardNodeMaterial() };
const art = createCityArt(parts, city, BANK_LAYOUTS);
art.prime(0, 0);

describe('HouseTarget (62.3)', () => {
  const panes = art.target.panesNear({ x: 0, y: 4, z: 0 }, 45);

  it('finds the windows of the houses around a place', () => {
    expect(panes.length).toBeGreaterThan(20);
    for (const p of panes) {
      expect(Math.hypot(p.nx, p.nz)).toBeCloseTo(1);
      expect(p.ax * p.nx + p.az * p.nz).toBeCloseTo(0);
      expect(p.wide).toBeLessThan(12);
    }
  });

  it('meets a window where it is, breaks it, and then finds it open', () => {
    // Somewhere on the glass that no bar or balcony is in front of.
    const struck = panes.flatMap((p) => {
      const from = { x: p.x + p.nx * 1.5 + p.ax * 0.1, y: p.y + 0.12, z: p.z + p.nz * 1.5 };
      const hit = art.target.strike(from, { x: -p.nx, y: 0, z: -p.nz }, 2);
      return hit?.pane?.key === p.key ? [hit] : [];
    });
    expect(struck.length).toBeGreaterThan(5);
    const [hit] = struck;
    if (!hit?.pane) throw new Error('no pane');
    expect(hit.stuff).toBe('glass');
    expect(hit.far).toBeCloseTo(1.5, 1);
    expect(hit.pane.broken).toBe(false);
    hit.pane.setBroken(true);
    const key = hit.pane.key;
    const now = art.target.panesNear({ x: 0, y: 4, z: 0 }, 45);
    expect(now.length).toBe(panes.length - 1);
    expect(now.some((p) => p.key === key)).toBe(false);
    hit.pane.setBroken(false);
    expect(art.target.panesNear({ x: 0, y: 4, z: 0 }, 45).length).toBe(panes.length);
  });

  it('is quick enough for a machine gun', () => {
    const [p] = panes;
    if (!p) throw new Error('no pane');
    const from = { x: p.x + p.nx * 1.5, y: p.y, z: p.z + p.nz * 1.5 };
    const start = performance.now();
    for (let i = 0; i < 100; i++) art.target.strike(from, { x: -p.nx, y: 0, z: -p.nz }, 2);
    // Generous: measured 0.1 to 0.3 ms each.
    expect((performance.now() - start) / 100).toBeLessThan(3);
  });
});
