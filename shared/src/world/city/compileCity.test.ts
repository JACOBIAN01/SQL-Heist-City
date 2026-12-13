import { describe, expect, it } from 'vitest';
import { citySettingsSchema } from '../../config/city';
import { DEFAULT_MOVEMENT_SETTINGS } from '../../config/movement';
import { SIM_DT } from '../../sim/input';
import { createBody, stepBody } from '../../sim/movement';
import { BANK_LAYOUTS, bankFootprint } from '../bank/banks';
import { anchorInReach, type GameMap, type MapBox } from '../map';
import { mapById } from '../maps';
import { cityMapById, cityMapIdFor, isCityMapId } from './cityMaps';
import { compileCity, KERB_HEIGHT } from './compileCity';
import { generateCity } from './generateCity';

const map = cityMapById('city') as GameMap;
const city = map.city;
if (!city) throw new Error('city map without a layout');

const BODY_RADIUS = 0.35;
/** Whether a standing body at (x, z) on the ground would be inside a box. */
const blocked = (m: GameMap, x: number, z: number, y = 0) =>
  m.boxes.some(
    (b: MapBox) =>
      x + BODY_RADIUS > b.minX &&
      x - BODY_RADIUS < b.maxX &&
      z + BODY_RADIUS > b.minZ &&
      z - BODY_RADIUS < b.maxZ &&
      y + 1.7 > b.minY &&
      y + DEFAULT_MOVEMENT_SETTINGS.stepHeight < b.maxY,
  );

/** Walks a body facing `yaw` for `seconds`; returns where it ends up. */
function walk(m: GameMap, x: number, z: number, yaw: number, seconds: number) {
  const body = createBody(x, 0, z);
  for (let i = 0; i < seconds * 60; i++)
    stepBody(
      body,
      { seq: i, moveX: 0, moveY: 127, yaw, pitch: 0, buttons: 0, viewLagMs: 0 },
      SIM_DT,
      m,
      DEFAULT_MOVEMENT_SETTINGS,
    );
  return body;
}

describe('city map ids', () => {
  it('resolves city and city:<seed> through mapById, once per id', () => {
    expect(mapById('city')).toBe(map);
    expect(mapById('city:abc')).toBe(mapById('city:abc'));
    expect(mapById('city:abc')).not.toBe(map);
    expect(mapById('city:abc')?.id).toBe('city:abc');
  });

  it('refuses ids that are not a city or carry an unsafe seed', () => {
    for (const id of ['cityx', 'city:', 'city:a b', 'city:../x', `city:${'a'.repeat(65)}`]) {
      expect(isCityMapId(id)).toBe(false);
      expect(mapById(id)).toBeUndefined();
    }
  });

  it('regenerates to exactly the same colliders (what server and client each do)', () => {
    const settings = citySettingsSchema.parse({ seed: 'abc' });
    const fresh = compileCity('city:abc', generateCity(settings, bankFootprint), BANK_LAYOUTS);
    expect(fresh).toEqual(mapById('city:abc'));
  });
});

describe('compileCity', () => {
  it('is a heist map: unarmed start, hospital respawns, safehouses and a vault per laid-out bank', () => {
    expect(map.unarmedStart).toBe(true);
    expect(map.halfSize).toBe(city.outskirts?.halfSize);
    expect(map.respawns).toEqual(city.hospital.beds);
    expect(map.anchors?.filter((a) => a.kind === 'safehouse').map((a) => a.id)).toEqual([
      'safehouse-1',
      'safehouse-2',
      'safehouse-3',
    ]);
    expect(map.vaults?.map((v) => v.bank)).toEqual([...BANK_LAYOUTS.values()].map((b) => b.id));
    expect(map.doors).toHaveLength(BANK_LAYOUTS.size);
  });

  it('stands a closed building on a bank site that has no layout', () => {
    const site = city.banks.find((b) => b.tier === 3);
    if (!site) throw new Error('no tier-3 site');
    const without3 = new Map([...BANK_LAYOUTS].filter(([tier]) => tier !== 3));
    const shellAt = (m: GameMap) =>
      m.boxes.find(
        (b) =>
          b.kind === 'shell' &&
          b.minX === site.x - site.width / 2 &&
          b.maxX === site.x + site.width / 2 &&
          b.minY === 0,
      );
    expect(shellAt(compileCity('city:closed', city, without3))).toBeDefined();
    expect(shellAt(map)).toBeUndefined(); // every tier has a layout now
    expect(map.vaults).toHaveLength(5);
  });

  it('keeps the streets clear: no collider stands on the asphalt', () => {
    const streets = city.streetLinesX.flatMap((x) => [x - 5, x, x + 5]);
    for (const x of streets)
      for (let z = -city.halfSize + 1; z < city.halfSize; z += 3) {
        expect(blocked(map, x, z)).toBe(false);
        expect(blocked(map, z, x)).toBe(false);
      }
  });

  it('puts every spawn, bed and safehouse pad on free ground', () => {
    for (const p of [...map.spawns, ...(map.respawns ?? [])])
      expect(blocked(map, p.x, p.z)).toBe(false);
    for (const a of map.anchors?.filter((x) => x.kind === 'safehouse') ?? [])
      expect(blocked(map, a.x, a.z)).toBe(false);
  });

  it('has kerbs low enough to step onto', () => {
    expect(KERB_HEIGHT).toBeLessThan(DEFAULT_MOVEMENT_SETTINGS.stepHeight);
    const block = city.blocks[0];
    if (!block) throw new Error('no blocks');
    // From the street onto the sidewalk and up to the first lot, walking north.
    const end = walk(map, (block.inner.minX + block.inner.maxX) / 2, block.outer.maxZ + 2, 0, 0.8);
    expect(end.z).toBeLessThan(block.outer.maxZ - 1);
  });

  it.each([...BANK_LAYOUTS.values()].map((b) => [b.name, b] as const))(
    'lets a player walk off the street, over the sidewalk and into %s',
    (_name, layout) => {
      const site = city.banks.find((b) => b.tier === layout.tier);
      const block = city.blocks.find((b) =>
        b.lots.some(
          (l) =>
            l.use === 'bank' &&
            site &&
            l.rect.minX <= site.x &&
            site.x <= l.rect.maxX &&
            l.rect.maxZ === site.z + site.depth / 2,
        ),
      );
      if (!site || !block) throw new Error(`no tier-${layout.tier} bank site`);
      const doorX = site.x + layout.entrance.x;
      const front = site.z + site.depth / 2;
      const end = walk(map, doorX, block.outer.maxZ + 4, 0, 4);
      // Well across the lobby (to the teller counter, or through its staff gap).
      expect(end.z).toBeLessThan(front - 8);
      expect(end.y).toBeLessThan(0.1); // inside, on the lobby floor
    },
  );

  it('can reach a safehouse pad from the street', () => {
    const pad = map.anchors?.find((a) => a.id === 'safehouse-1');
    const block = city.blocks.find((b) =>
      b.lots.some(
        (l) =>
          l.use === 'safehouse' &&
          pad &&
          l.rect.minX <= pad.x &&
          pad.x <= l.rect.maxX &&
          l.rect.minZ <= pad.z &&
          pad.z <= l.rect.maxZ,
      ),
    );
    if (!pad || !block) throw new Error('no safehouse');
    const body = walk(map, pad.x, block.outer.maxZ + 4, 0, 3);
    // Walking north from the street stops at the wall behind the pad, in reach of it.
    expect(anchorInReach(pad, body.x, body.y, body.z)).toBe(true);
  });

  it('parks cars along the kerbs, clear of buildings, spawns and each other', () => {
    const cars = map.parkedCars ?? [];
    expect(cars.length).toBeGreaterThan(20);
    expect(cars.length).toBeLessThan(120);
    const spec = { length: 4.2, width: 2.1 }; // the largest footprint any kind has
    const reach = Math.hypot(spec.length, spec.width) / 2;
    for (const car of cars) {
      // Every corner of the footprint is clear of the walls and blocks.
      const fx = -Math.sin(car.yaw);
      const fz = -Math.cos(car.yaw);
      for (const [a, b] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ] as const) {
        const x = car.x + fx * a * (spec.length / 2) - fz * b * (spec.width / 2);
        const z = car.z + fz * a * (spec.length / 2) + fx * b * (spec.width / 2);
        // A corner inside anything taller than a kerb would be a car stuck in a wall.
        const inside = map.boxes.some(
          (b) => b.maxY > 0.3 && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ,
        );
        expect(inside, `car at ${car.x},${car.z}`).toBe(false);
      }
      for (const p of map.spawns) expect(Math.hypot(p.x - car.x, p.z - car.z)).toBeGreaterThan(1.5);
      for (const other of cars)
        if (other !== car)
          expect(Math.hypot(other.x - car.x, other.z - car.z)).toBeGreaterThan(reach);
    }
  });

  it('stays a few hundred colliders, cheap for the collision grid', () => {
    // Bank furniture adds a few dozen solid boxes (Phase 11); the grid still answers from cells, not the total.
    expect(map.boxes.length).toBeLessThan(1500);
  });
});

describe('city ids carry the generation settings', () => {
  it('round-trips changed settings through the id', () => {
    const settings = citySettingsSchema.parse({ seed: 'autumn', blocks: 6, banks: 4 });
    const id = cityMapIdFor(settings);
    expect(id).toBe('city:autumn~blocks=6~banks=4');
    expect(isCityMapId(id)).toBe(true);
    const built = cityMapById(id);
    expect(built?.id).toBe(id);
    expect(built?.vaults?.length).toBe(4);
  });

  it('keeps the plain id for default settings, and refuses unknown or invalid ones', () => {
    expect(cityMapIdFor(citySettingsSchema.parse({}))).toBe('city');
    expect(cityMapById('city~nope=3')).toBeUndefined();
    expect(cityMapById('city~blocks=99')).toBeUndefined();
  });
});
