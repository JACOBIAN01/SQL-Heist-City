import { describe, expect, it } from 'vitest';
import { STOP_LINE, mapById } from '@heist/shared';
import { CELLS, cellOnSheet } from './paintSheet';
import { planPaint, tagsOn } from './planPaint';
import { paintGeometry } from './StreetPaint';

const city = mapById('city')?.city;
if (!city) throw new Error('no city');
const marks = planPaint(city);
const half = city.settings.streetWidth / 2;

describe('planPaint', () => {
  it('is the same for everybody', () => {
    expect(planPaint(city)).toEqual(marks);
  });

  it('draws a line before every junction, where the server stops its cars', () => {
    const lines = marks.filter((m) => m.cell === 'solid' && m.long === STOP_LINE.wide);
    const roads = city.streetLinesX.length * (city.streetLinesZ.length - 1) * 2;
    expect(lines.length).toBe(roads * 2);
    for (const l of lines) {
      const across = Math.abs(l.dx) > 0.5 ? l.x : l.z;
      const from = Math.min(...city.streetLinesX.map((x) => Math.abs(across - x))) - half;
      expect(from).toBeCloseTo(STOP_LINE.line + STOP_LINE.wide / 2, 5);
    }
  });

  it('keeps the lines on the right-hand side of who drives up to them', () => {
    for (const l of marks.filter((m) => m.cell === 'solid' && m.long === STOP_LINE.wide)) {
      const [across, right] = Math.abs(l.dx) > 0.5 ? [l.z, l.dx] : [l.x, -l.dz];
      const line = city.streetLinesX.reduce((a, b) =>
        Math.abs(b - across) < Math.abs(a - across) ? b : a,
      );
      expect(Math.sign(across - line)).toBe(Math.sign(right));
    }
  });

  it('puts cracks under the paint and lids on top', () => {
    const order = marks.map((m) => m.cell);
    expect(order.lastIndexOf('crack')).toBeLessThan(order.indexOf('solid'));
    expect(order.lastIndexOf('solid')).toBeLessThan(order.indexOf('manhole'));
  });

  it('is one light shape that faces up', () => {
    expect(marks.length).toBeLessThan(9000);
    const g = paintGeometry(marks.slice(0, 50));
    const [p, i] = [g.getAttribute('position'), g.index];
    for (let t = 0; t < (i?.count ?? 0); t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => i?.getX(t + k) ?? 0) as [number, number, number];
      const up =
        (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) -
        (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a));
      expect(up).toBeGreaterThan(0);
    }
  });
});

describe('tagsOn', () => {
  it('sprays along the wall, facing away from it', () => {
    const tags = tagsOn([{ x: 5, z: 0, nx: 0, nz: 1, wide: 12 }], 'x');
    expect(tags.length).toBe(2);
    for (const t of tags) {
      expect(t.upright).toBe(true);
      expect(t.z).toBe(0);
      expect(Math.abs(t.x - 5)).toBeLessThan(6);
    }
    const g = paintGeometry(tags);
    const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
    // Read from in front (looking along −z), the text runs towards +x.
    expect(p.getX(1)).toBeGreaterThan(p.getX(0));
    expect(uv.getX(1)).toBeGreaterThan(uv.getX(0));
  });
});

describe('the paint sheet', () => {
  it('has no drawings on top of each other', () => {
    const taken = new Set<string>();
    for (const [x, y, w, h] of Object.values(CELLS))
      for (let i = 0; i < w; i++)
        for (let j = 0; j < h; j++) {
          const key = `${x + i},${y + j}`;
          expect(taken.has(key)).toBe(false);
          expect(Math.max(x + i, y + j)).toBeLessThan(8);
          taken.add(key);
        }
    const [u, v, w, h] = cellOnSheet('tag7');
    expect(u + w).toBeLessThan(1);
    expect(v).toBeGreaterThan(0);
    expect(v + h).toBeLessThan(0.126);
  });
});
