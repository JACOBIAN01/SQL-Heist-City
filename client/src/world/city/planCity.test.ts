import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BANK_1, BANK_LAYOUTS, KERB_HEIGHT, mapById, type Rect } from '@heist/shared';
import { parseKitManifest } from './kitManifest';
import { subtractRects, wallNormal, type WallQuad } from './plan';
import { houseTop, PARAPET } from './building/house';
import { isTower } from './building/styles';
import { SURFACES } from './building/surfaces';
import { planCity } from './planCity';

const city = mapById('city')?.city;
if (!city) throw new Error('no city layout');
const plans = planCity(city, BANK_LAYOUTS);
const kit = parseKitManifest(
  JSON.parse(readFileSync(join(__dirname, '../../../public/city/kit.json'), 'utf8')),
);
const area = (r: Rect) => (r.maxX - r.minX) * (r.maxZ - r.minZ);

describe('subtractRects', () => {
  it('covers exactly the rect minus the holes, without overlaps', () => {
    const rect = { minX: 0, maxX: 10, minZ: 0, maxZ: 10 };
    const holes = [
      { minX: 2, maxX: 4, minZ: 2, maxZ: 8 },
      { minX: 6, maxX: 10, minZ: 0, maxZ: 3 },
    ];
    const parts = subtractRects(rect, holes);
    expect(parts.reduce((a, r) => a + area(r), 0)).toBe(100 - 12 - 12);
    for (const p of parts)
      for (const h of holes)
        expect(p.minX < h.maxX && h.minX < p.maxX && p.minZ < h.maxZ && h.minZ < p.maxZ).toBe(
          false,
        );
  });
});

describe('wallNormal', () => {
  it('faces the right-hand side of from → to, seen from above', () => {
    const w = (to: { x: number; z: number }): WallQuad => ({
      from: { x: 0, z: 0 },
      to,
      bottom: 0,
      top: 1,
      surface: 'paving',
    });
    expect(wallNormal(w({ x: 1, z: 0 }))).toEqual({ x: -0, z: 1 }); // walking east, faces south
    expect(wallNormal(w({ x: 0, z: 1 }))).toEqual({ x: -1, z: 0 }); // walking south, faces west
  });
});

describe('planCity', () => {
  it('plans one chunk per block, the same way every time', () => {
    expect(plans).toHaveLength(city.blocks.length);
    expect(planCity(city, BANK_LAYOUTS)).toEqual(plans);
  });

  it('only uses pieces and surfaces there are', () => {
    for (const p of plans) {
      for (const pl of p.placements) expect(kit.pieces[pl.piece], pl.piece).toBeDefined();
      for (const q of [...p.ground, ...p.walls]) expect(SURFACES).toContain(q.surface);
    }
  });

  it('paves every square metre of the city at street or kerb level, exactly once', () => {
    const paved = plans.flatMap((p) => p.ground.filter((q) => q.y <= KERB_HEIGHT));
    const total = paved.reduce((a, q) => a + area(q.rect), 0);
    expect(total).toBeCloseTo((2 * city.halfSize) ** 2, 3);
  });

  const houses = plans.flatMap((p) => p.houses);

  it('builds a house on every shell and bank of the layout, and never a lower one', () => {
    const shells = city.blocks.flatMap((b) => b.lots.flatMap((l) => l.buildings));
    expect(houses).toHaveLength(shells.length + city.banks.length);
    for (const s of shells) {
      const h = houses.find((o) => o.rect.minX === s.rect.minX && o.rect.minZ === s.rect.minZ);
      expect(h?.storeys).toBeGreaterThanOrEqual(s.storeys);
    }
  });

  it('puts the skyscrapers downtown, and one of them above all others', () => {
    const tall = plans.flatMap((p, i) =>
      p.houses.filter((h) => h.storeys > 12).map(() => city.blocks[i]?.district),
    );
    expect(tall.length).toBeGreaterThan(8);
    expect(new Set(tall)).toEqual(new Set(['downtown']));
    const [first, second] = houses.map((h) => h.storeys).sort((a, b) => b - a);
    expect(first).toBeGreaterThan(second ?? 0);
  });

  it('leaves the hospital and the banks as high as the server has them', () => {
    const h = city.hospital.building;
    const hospital = houses.find((o) => o.rect.minX === h.minX && o.rect.minZ === h.minZ);
    const lot = city.blocks.flatMap((b) => b.lots).find((l) => l.use === 'hospital');
    expect(hospital?.storeys).toBe(lot?.buildings[0]?.storeys);
    for (const bank of houses.filter((o) => o.style === 'bank'))
      expect(bank.storeys).toBeLessThan(9);
  });

  it('gives every building a shadow up to its parapet, and a tower one for each of its blocks', () => {
    for (const p of plans)
      for (const h of p.houses) {
        const own = p.casters.filter(
          (c) =>
            c.rect.minX >= h.rect.minX &&
            c.rect.maxX <= h.rect.maxX &&
            c.rect.minZ >= h.rect.minZ &&
            c.rect.maxZ <= h.rect.maxZ,
        );
        expect(Math.max(...own.map((c) => c.height))).toBe(houseTop(h) + PARAPET);
        if (!isTower(h.style)) expect(own).toHaveLength(1);
      }
  });

  it('tells houses which stretches of their front are shops', () => {
    const fronts = houses.flatMap((h) => h.sides.flatMap((s) => s.shops));
    expect(fronts.length).toBeGreaterThan(100);
    for (const s of fronts) expect(s.to - s.from).toBeCloseTo(5);
  });

  it('keeps every placement in or at the edge of its chunk', () => {
    for (const p of plans)
      for (const pl of p.placements) {
        expect(pl.x).toBeGreaterThanOrEqual(p.bounds.minX - 1);
        expect(pl.x).toBeLessThanOrEqual(p.bounds.maxX + 1);
        expect(pl.z).toBeGreaterThanOrEqual(p.bounds.minZ - 1);
        expect(pl.z).toBeLessThanOrEqual(p.bounds.maxZ + 1);
      }
  });

  it('leaves Bank 1’s front door open', () => {
    const site = city.banks.find((b) => b.tier === 1);
    if (!site) throw new Error('no bank 1');
    const bank = houses.find((h) => h.rect.minX === site.x - site.width / 2 && h.style === 'bank');
    const front = bank?.sides.find((s) => s.turn === 0);
    const door = site.width / 2 + BANK_1.entrance.x;
    expect(front?.gap?.from).toBeCloseTo(door - BANK_1.entrance.width / 2);
    expect(front?.gap?.to).toBeCloseTo(door + BANK_1.entrance.width / 2);
  });

  it('marks the roads: centre lines and a crosswalk at each end of every segment', () => {
    const decals = plans.flatMap((p) => p.placements).filter((pl) => pl.piece.startsWith('Decal_'));
    const segments = 2 * (city.settings.blocks + 1) * city.settings.blocks;
    expect(decals.filter((d) => d.piece === 'Decal_Crosswalk_Wide')).toHaveLength(2 * segments);
    expect(decals.filter((d) => d.piece === 'Decal_DoubleYellow_Straight').length).toBeGreaterThan(
      segments * 5,
    );
  });
});
