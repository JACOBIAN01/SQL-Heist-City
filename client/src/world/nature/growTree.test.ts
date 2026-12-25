import { describe, expect, it } from 'vitest';
import { growTree, TREE_KINDS } from './growTree';

describe('growTree', () => {
  it.each(TREE_KINDS)('grows the same %s every time, simpler the farther off it is', (kind) => {
    const triangles = (['near', 'middle', 'far'] as const).map((c) => {
      const g = growTree(kind, c);
      expect(growTree(kind, c).getAttribute('position').array).toEqual(
        g.getAttribute('position').array,
      );
      for (const v of g.getAttribute('normal').array)
        if (!Number.isFinite(v)) throw new Error('normal');
      return (g.index?.count ?? 0) / 3;
    });
    const [near = 0, middle = 0, far = 0] = triangles;
    expect(near).toBeLessThan(5000);
    expect(middle).toBeLessThan(near / 2);
    expect(far).toBeLessThan(200);
  });

  it('keeps a street tree off the houses, three metres from the kerb', () => {
    for (const kind of ['plane', 'maple'] as const) {
      const g = growTree(kind, 'near');
      g.computeBoundingBox();
      expect(g.boundingBox?.max.x).toBeLessThan(3.4);
      expect(g.boundingBox?.max.y).toBeGreaterThan(6);
    }
  });

  it('lets the wind move the top and hold the foot still', () => {
    const g = growTree('plane', 'near');
    const [at, live] = [g.getAttribute('position'), g.getAttribute('aLive')];
    for (let i = 0; i < at.count; i++) {
      if (at.getY(i) < 0.5) expect(live.getX(i)).toBeLessThan(0.01);
      if (at.getY(i) > 7) expect(live.getX(i)).toBeGreaterThan(0.2);
    }
  });
});
