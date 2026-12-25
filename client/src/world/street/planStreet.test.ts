import { describe, expect, it } from 'vitest';
import { mapById, type CityLayout } from '@heist/shared';
import { planStreet, PROP_KINDS, SHOP_NAMES } from './planStreet';

const city = mapById('city')?.city as CityLayout;
const plan = planStreet(city);
const blockAt = (x: number, z: number) =>
  city.blocks.find(
    (b) => x >= b.outer.minX && x <= b.outer.maxX && z >= b.outer.minZ && z <= b.outer.maxZ,
  );

/** These share their place with what grows in them. */
const UNDER_A_TREE = new Set<string>(['grate', 'planter']);

describe('planStreet', () => {
  it('dresses the city the same way every time', () => {
    expect(planStreet(city)).toEqual(plan);
    expect(plan.props.length).toBeGreaterThan(400);
    expect(plan.shops.length).toBeGreaterThan(50);
  });

  it('stands everything on the sidewalk or on a square: off the road and off the houses', () => {
    for (const p of plan.props) {
      // Beyond the last street there is no pavement; its signals stand in the grass.
      if (Math.max(Math.abs(p.x), Math.abs(p.z)) > city.halfSize) {
        expect(p.kind).toBe('signal');
        continue;
      }
      const block = blockAt(p.x, p.z);
      if (!block) throw new Error(`${p.kind} on the road at ${p.x}, ${p.z}`);
      const { inner } = block;
      const onLot = p.x > inner.minX && p.x < inner.maxX && p.z > inner.minZ && p.z < inner.maxZ;
      const onSquare = block.lots.some(
        ({ use, rect: r }) =>
          use === 'plaza' && p.x > r.minX && p.x < r.maxX && p.z > r.minZ && p.z < r.maxZ,
      );
      expect(onLot && !onSquare).toBe(false);
    }
  });

  it('puts every shop against the front of a building, facing the street', () => {
    const buildings = city.blocks.flatMap((b) => b.lots.flatMap((l) => l.buildings));
    const inside = (x: number, z: number) =>
      buildings.some(({ rect: r }) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ);
    for (const s of plan.shops) {
      const [ox, oz] = [Math.sin(s.turn) * 0.5, Math.cos(s.turn) * 0.5];
      expect(inside(s.x - ox, s.z - oz)).toBe(true);
      expect(inside(s.x + ox, s.z + oz)).toBe(false);
      expect(SHOP_NAMES[s.name]).toBeDefined();
    }
  });

  it('makes squares of the open lots: trees, benches that look in, and bushes in planters', () => {
    const plazas = city.blocks.flatMap((b) => b.lots.filter((l) => l.use === 'plaza'));
    expect(plazas.length).toBeGreaterThan(5);
    for (const { rect: r } of plazas) {
      const here = plan.props.filter(
        (p) => p.x > r.minX && p.x < r.maxX && p.z > r.minZ && p.z < r.maxZ,
      );
      expect(here.filter((p) => p.kind === 'planter')).toHaveLength(4);
      for (const p of here.filter((p) => p.kind === 'planter'))
        expect(here.some((q) => q.kind === 'bush' && q.x === p.x && q.z === p.z)).toBe(true);
      expect(here.filter((p) => p.kind === 'bench')).toHaveLength(4);
    }
  });

  it('leaves room between things', () => {
    for (const block of city.blocks) {
      const here = plan.props.filter(
        (p) => blockAt(p.x, p.z) === block && !UNDER_A_TREE.has(p.kind),
      );
      for (const a of here)
        for (const b of here) {
          if (a === b) continue;
          const wide = a.kind === 'shelter' || b.kind === 'shelter' ? 2 : 0.9;
          const apart = Math.hypot(a.x - b.x, a.z - b.z);
          if (apart < wide) throw new Error(`${a.kind} in ${b.kind}: ${apart.toFixed(2)} m`);
        }
    }
  });

  it('has a sign at every bus shelter', () => {
    const shelters = plan.props.filter((p) => p.kind === 'shelter');
    expect(shelters.length).toBeGreaterThan(5);
    for (const s of shelters)
      expect(
        plan.props.some((p) => p.kind === 'sign' && Math.hypot(p.x - s.x, p.z - s.z) < 3.5),
      ).toBe(true);
  });

  it('gives each district a look of its own', () => {
    const looks = new Map<string, string>();
    for (const district of new Set(city.blocks.map((b) => b.district))) {
      const counts = PROP_KINDS.filter((k) =>
        plan.props.some((p) => p.kind === k && blockAt(p.x, p.z)?.district === district),
      );
      looks.set(district, counts.join());
    }
    expect(looks.size).toBeGreaterThan(1);
    expect(new Set(looks.values()).size).toBeGreaterThan(1);
    expect([...looks.values()].every((l) => l.includes('lamp'))).toBe(true);
  });
});
