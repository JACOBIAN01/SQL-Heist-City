import { describe, expect, it } from 'vitest';
import { mapById } from '@heist/shared';
import { planPaint } from '../paint/planPaint';
import { carried, Litter, PIECES } from './Litter';
import { steamingLids } from './Steam';

const city = mapById('city')?.city;
if (!city) throw new Error('no city');

describe('steam', () => {
  it('comes out of some lids, the same ones for everybody, all in the street', () => {
    const lids = steamingLids(planPaint(city));
    expect(steamingLids(planPaint(city))).toEqual(lids);
    expect(lids.length).toBeGreaterThan(8);
    expect(lids.length).toBeLessThan(60);
    const half = city.settings.streetWidth / 2;
    for (const { x, z } of lids) {
      const off = (lines: readonly number[], at: number) =>
        Math.min(...lines.map((l) => Math.abs(l - at)));
      expect(Math.min(off(city.streetLinesX, x), off(city.streetLinesZ, z))).toBeLessThan(half);
    }
  });
});

describe('litter', () => {
  it('sets off with a gust and comes to rest again, and never goes back', () => {
    let last = 0;
    const steps: number[] = [];
    for (let t = 0.1; t < 18; t += 0.1) {
      const now = carried(t, 9);
      expect(now).toBeGreaterThanOrEqual(last);
      steps.push(now - last);
      last = now;
    }
    expect(Math.min(...steps)).toBeLessThan(0.002);
    expect(Math.max(...steps)).toBeGreaterThan(0.15);
  });

  it('is one draw call for all pieces', () => {
    expect(new Litter(city).mesh.geometry.instanceCount).toBe(PIECES);
  });
});
