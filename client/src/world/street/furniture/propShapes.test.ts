import { describe, expect, it } from 'vitest';
import { PROP_KINDS } from '../planStreet';
import { awningGeometry, propGeometry, SHELTER } from './propShapes';

/** The most triangles one of a kind may have: lamps are drawn by the dozen, a stall is not. */
const MOST = { lamp: 700, bollard: 500, meter: 1200 } as Record<string, number>;

describe('propGeometry', () => {
  it.each(PROP_KINDS)('%s stands on the ground, is solid and not too heavy', (kind) => {
    const g = propGeometry(kind);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox ?? { min: { y: NaN }, max: { y: NaN } };
    // A signal's post goes on into the ground.
    expect(min.y).toBeGreaterThan(kind === 'signal' ? -0.3 : -0.05);
    expect(min.y).toBeLessThan(0.2);
    expect(max.y).toBeGreaterThan(0.6);
    const triangles = (g.index?.count ?? g.getAttribute('position').count) / 3;
    expect(triangles).toBeLessThan(MOST[kind] ?? 9000);
    for (const v of g.getAttribute('normal').array) expect(Number.isFinite(v)).toBe(true);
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
