import { describe, expect, it } from 'vitest';
import { mapById } from '@heist/shared';
import { ACROSS, FarShore, farShoreGeometry } from './FarShore';

const o = mapById('city')?.city?.outskirts;
if (!o) throw new Error('the city has no country round it');

describe('FarShore', () => {
  const g = farShoreGeometry(o);
  const position = g.getAttribute('position');

  it('is one shape, light enough to forget about', () => {
    expect((g.index?.count ?? 0) / 3).toBeLessThan(12_000);
    expect(Array.from(position.array).every(Number.isFinite)).toBe(true);
  });

  it('stands across the water; only the bridge comes nearer', () => {
    const near = new Set<number>();
    for (let i = 0; i < position.count; i++)
      if (position.getZ(i) < o.waterZ + ACROSS - 5) near.add(Math.round(position.getX(i) / 40));
    expect(near.size).toBeGreaterThan(0);
    expect(near.size).toBeLessThan(3);
    for (let i = 0; i < position.count; i++)
      expect(position.getZ(i)).toBeGreaterThan(o.waterZ + 40);
  });

  it('has towers higher than anything beside them', () => {
    g.computeBoundingBox();
    expect(g.boundingBox?.max.y).toBeGreaterThan(150);
    expect(g.boundingBox?.max.y).toBeLessThan(300);
  });

  it('goes to bed late at night', () => {
    const shore = new FarShore(o);
    expect(() => {
      shore.setNight(1, 22);
      shore.setNight(1, 2);
    }).not.toThrow();
    expect(shore.mesh.name).toBe('far-shore');
  });
});
