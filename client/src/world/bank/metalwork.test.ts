import { describe, expect, it } from 'vitest';
import { block, plateWithHole, turned } from './metalwork';

describe('metalwork', () => {
  it('turns a part whose faces look away from the metal', () => {
    // A solid disc, 1 m wide and 0.2 thick: from the back middle, round the rim, to the front.
    const g = turned(
      [
        [0.0001, 0],
        [1, 0],
        [1, 0.2],
        [0.0001, 0.2],
      ],
      24,
    );
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const index = g.getIndex()?.array ?? [];
    for (let i = 0; i < index.length; i += 3) {
      const [a = 0, b = 0, c = 0] = index.slice(i, i + 3);
      const u = [p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a)] as const;
      const v = [p.getX(c) - p.getX(a), p.getY(c) - p.getY(a), p.getZ(c) - p.getZ(a)] as const;
      const cross = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ];
      const facing =
        n.getX(a) * (cross[0] ?? 0) + n.getY(a) * (cross[1] ?? 0) + n.getZ(a) * (cross[2] ?? 0);
      expect(facing).toBeGreaterThanOrEqual(-1e-9);
      const out = p.getX(a) * n.getX(a) + p.getY(a) * n.getY(a) + (p.getZ(a) - 0.1) * n.getZ(a);
      expect(out).toBeGreaterThan(0);
    }
  });

  it('lays pictures in metres', () => {
    const uv = block(2, 1, 0.5).getAttribute('uv');
    const us = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
    expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(2);
  });

  it('cuts a round hole in a plate', () => {
    const p = plateWithHole(3, 3, 1, 0).getAttribute('position');
    for (let i = 0; i < p.count; i++)
      expect(Math.hypot(p.getX(i), p.getY(i))).toBeGreaterThan(0.999);
  });
});
