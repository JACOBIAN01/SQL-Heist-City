import { describe, expect, it } from 'vitest';
import { Vector3, type BufferGeometry } from 'three';
import { BANK_LAYOUTS, mapById } from '@heist/shared';
import type { Turn } from '../plan';
import { planCity } from '../planCity';
import { buildBlockGeometry } from '../chunkGeometry';
import { buildHouse } from './buildHouse';
import { CityGeometry, SPECIAL } from './CityGeometry';
import type { HousePlan, HouseSide } from './house';
import { HOUSES, TOWERS, type StyleId } from './styles';
import { testSkins } from './testSkins';

const skins = testSkins();
const side = (turn: Turn, over: Partial<HouseSide> = {}): HouseSide => ({
  turn,
  street: turn === 0,
  hiddenStoreys: 0,
  shops: [],
  ...over,
});
const house = (style: StyleId, over: Partial<HousePlan> = {}): HousePlan => ({
  rect: { minX: 0, maxX: 18, minZ: 0, maxZ: 16 },
  storeys: style in TOWERS ? 26 : 5,
  storeyHeight: 3,
  style,
  seed: 'here',
  sides: [side(0), side(1), side(2), side(3)],
  roof: true,
  ...over,
});
const build = (plan: HousePlan, fine = true): BufferGeometry => {
  const out = new CityGeometry();
  buildHouse(out, skins, plan, fine);
  return out.build();
};
const count = (g: BufferGeometry) => (g.index?.count ?? 0) / 3;
const styles = [...Object.keys(HOUSES), ...Object.keys(TOWERS)] as StyleId[];

/** Triangles that are seen from the wrong side: their corners run against their normal. */
function insideOut(g: BufferGeometry): number {
  const [p, n, index] = [g.getAttribute('position'), g.getAttribute('normal'), g.index];
  const v = [new Vector3(), new Vector3(), new Vector3()] as const;
  const out = new Vector3();
  let wrong = 0;
  for (let t = 0; t < count(g); t++) {
    const [a, b, c] = [0, 1, 2].map((k) => index?.getX(t * 3 + k) ?? 0) as [number, number, number];
    v[0].fromBufferAttribute(p, a);
    v[1].fromBufferAttribute(p, b).sub(v[0]);
    v[2].fromBufferAttribute(p, c).sub(v[0]);
    if (v[1].cross(v[2]).dot(out.fromBufferAttribute(n, a)) < 0) wrong++;
  }
  return wrong;
}

describe('buildHouse', () => {
  it.each(styles)('%s: every wall, bar and step faces the way it is seen from', (style) => {
    for (const seed of ['here', 'there', 'a', 'b', 'c', 'd'])
      for (const fine of [true, false])
        expect(insideOut(build(house(style, { seed }), fine))).toBe(0);
  });

  it.each(styles)('%s: stays inside its plot, but for what hangs on its front', (style) => {
    const box = build(house(style)).boundingBox;
    expect(box?.min.y).toBeGreaterThanOrEqual(0);
    expect(box?.min.x).toBeGreaterThan(-1.3);
    expect(box?.max.x).toBeLessThan(19.3);
    expect(box?.max.z).toBeLessThan(17.3);
  });

  it('is the same house every time, and another one from another seed', () => {
    const position = (g: BufferGeometry) => Array.from(g.getAttribute('position').array);
    expect(position(build(house('walkup')))).toEqual(position(build(house('walkup'))));
    expect(position(build(house('walkup')))).not.toEqual(
      position(build(house('walkup', { seed: 'there' }))),
    );
  });

  it('has the same rooms behind its windows from afar as from close by', () => {
    const rooms = (g: BufferGeometry) => {
      const [layer, tint] = [g.getAttribute('_layer'), g.getAttribute('_tint')];
      const seen = new Set<string>();
      for (let i = 0; i < layer.count; i++)
        if (layer.getX(i) >= SPECIAL.glass) seen.add(`${tint.getX(i)},${tint.getY(i)}`);
      return seen;
    };
    for (const style of styles)
      expect(rooms(build(house(style), false))).toEqual(rooms(build(house(style))));
  });

  it('costs a fraction of its triangles from afar', () => {
    for (const style of ['walkup', 'prewar', 'stucco', 'loft'] as const)
      expect(count(build(house(style), false))).toBeLessThan(count(build(house(style))) / 5);
  });

  it('builds nothing on a side a neighbour hides', () => {
    const hidden = (n: number) =>
      count(build(house('walkup', { sides: [side(3, { hiddenStoreys: n })], roof: false })));
    expect(hidden(5)).toBe(0);
    expect(hidden(2)).toBeLessThan(hidden(0));
  });

  it('notes the same ledges for the shadows near and far', () => {
    const ledges = (fine: boolean) => {
      const out = new CityGeometry();
      buildHouse(out, skins, house('stucco'), fine);
      return out.ledges;
    };
    expect(ledges(true).length).toBeGreaterThan(5);
    expect(ledges(false)).toEqual(ledges(true));
  });

  it('keeps a wall free of windows where an advert is painted on it', () => {
    const mural = { middle: 8, width: 10, poster: 1 };
    const panes = (over: Partial<HouseSide>) => {
      const g = build(house('walkup', { sides: [side(1, over)], roof: false }));
      return Array.from(g.getAttribute('_layer').array).filter((l) => l >= SPECIAL.glass).length;
    };
    expect(panes({})).toBeGreaterThan(0);
    expect(panes({ mural })).toBe(0);
  });

  it('leaves the door of a bank open', () => {
    const gap = { from: 7, to: 10, height: 2.6 };
    const g = build(house('bank', { sides: [side(0, { gap })], roof: false, outset: 0.22 }));
    const [p, index] = [g.getAttribute('position'), g.index];
    // No triangle of the ground floor has its middle in the doorway.
    for (let t = 0; t < count(g); t++) {
      const at = new Vector3();
      for (let k = 0; k < 3; k++)
        at.add(new Vector3().fromBufferAttribute(p, index?.getX(t * 3 + k) ?? 0));
      at.divideScalar(3);
      expect(at.x > gap.from && at.x < gap.to && at.y < 2).toBe(false);
    }
  });
});

describe('the whole city', () => {
  const city = mapById('city')?.city;
  if (!city) throw new Error('no city');
  const plans = planCity(city, BANK_LAYOUTS);

  it('stays inside its share of the triangles', () => {
    const far = plans.map((p) => count(buildBlockGeometry(skins, p, false).geometry));
    expect(far.reduce((a, b) => a + b, 0)).toBeLessThan(400_000);
    const near = plans.slice(0, 8).map((p) => count(buildBlockGeometry(skins, p, true).geometry));
    expect(Math.max(...near)).toBeLessThan(140_000);
  });
});
