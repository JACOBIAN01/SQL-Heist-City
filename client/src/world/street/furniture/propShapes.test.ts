import { describe, expect, it } from 'vitest';
import { isTree, PROP_KINDS } from '../planStreet';
import { awningGeometry, propGeometry, SHELTER, simplerShapes } from './propShapes';

/** The most triangles one of a kind may have: lamps are drawn by the dozen, a stall is not. */
const MOST = { lamp: 700, bollard: 500, meter: 1200 } as Record<string, number>;

describe('propGeometry', () => {
  it.each(PROP_KINDS)('%s stands on the ground, is solid and not too heavy', (kind) => {
    const g = propGeometry(kind);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox ?? { min: { y: NaN }, max: { y: NaN } };
    // A signal's post goes on into the ground.
    expect(min.y).toBeGreaterThan(kind === 'signal' || isTree(kind) ? -0.4 : -0.05);
    expect(min.y).toBeLessThan(0.03);
    expect(max.y).toBeGreaterThan(kind === 'grate' ? 0.03 : 0.6);
    const triangles = (g.index?.count ?? g.getAttribute('position').count) / 3;
    expect(triangles).toBeLessThan(MOST[kind] ?? 9000);
    for (const v of g.getAttribute('normal').array) expect(Number.isFinite(v)).toBe(true);
  });

  it('has a simple shape for what is seen from far off, as tall as the real one', () => {
    for (const kind of ['lamp', 'signal'] as const) {
      const [near, far] = [propGeometry(kind), simplerShapes(kind)[0]?.geometry];
      if (!far) throw new Error(`no far shape for ${kind}`);
      near.computeBoundingBox();
      far.computeBoundingBox();
      expect(far.boundingBox?.max.y).toBeCloseTo(near.boundingBox?.max.y ?? 0, 0);
      expect((far.index?.count ?? far.getAttribute('position').count) / 3).toBeLessThan(110);
    }
  });

  it('keeps the bus shelter on the pavement', () => {
    const g = propGeometry('shelter');
    g.computeBoundingBox();
    expect(g.boundingBox?.max.z).toBeLessThan(0.55);
    expect(g.boundingBox?.min.z).toBeGreaterThan(-SHELTER.deep);
  });

  it('makes an awning a metre wide', () => {
    const g = awningGeometry();
    g.computeBoundingBox();
    expect(g.boundingBox?.max.x).toBeCloseTo(0.5, 1);
  });
});
