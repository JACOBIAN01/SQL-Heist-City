import { describe, expect, it } from 'vitest';
import { mapById } from '@heist/shared';
import { planOverhead, pointOnCable } from './planOverhead';
import { cableGeometry, postGeometry } from './Overhead';

const city = mapById('city')?.city;
if (!city) throw new Error('no city');
const plan = planOverhead(city);

describe('planOverhead', () => {
  it('is the same for everybody and has both poles and lamps', () => {
    expect(planOverhead(city)).toEqual(plan);
    expect(plan.posts.filter((p) => p.kind === 'wood').length).toBeGreaterThan(10);
    expect(plan.strings.length).toBeGreaterThan(3);
  });

  it('stands every post off the road', () => {
    const half = city.settings.streetWidth / 2;
    for (const p of plan.posts)
      expect(Math.min(...city.streetLinesX.map((x) => Math.abs(p.x - x)))).toBeGreaterThan(half);
  });

  it('hangs nothing low enough for a truck, and no line over a whole block', () => {
    for (const c of plan.cables) {
      expect(pointOnCable(c, 0.5).y).toBeGreaterThan(4.8);
      expect(Math.hypot(c.to.x - c.from.x, c.to.z - c.from.z)).toBeLessThan(35);
    }
    for (const s of plan.strings) for (const b of s.bulbs) expect(b.y).toBeGreaterThan(4.8);
  });

  it('is light to draw', () => {
    const triangles = [cableGeometry(plan.cables), postGeometry(plan.posts)].reduce(
      (sum, g) => sum + (g.index?.count ?? 0) / 3,
      0,
    );
    expect(triangles).toBeLessThan(60_000);
  });
});
