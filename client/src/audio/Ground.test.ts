import { describe, expect, it } from 'vitest';
import { BANK_LAYOUTS, box, cityMapById, type GameMap } from '@heist/shared';
import { DEFAULT_CITY_SETTINGS, cityMapIdFor } from '@heist/shared';
import { answerOf, CityAcoustics, SPACES } from './acoustics';
import { Ground } from './Ground';

const plain: GameMap = {
  id: 'm',
  halfSize: 50,
  spawns: [],
  boxes: [
    box('interior', 0, 0, 10, 0.2, 10, 3.8), // a floor, top at 4
    box('crate', 20, 0, 2, 1, 2),
    box('kerb', -20, 0, 4, 0.15, 4),
  ],
};
const city = cityMapById(cityMapIdFor(DEFAULT_CITY_SETTINGS)) as GameMap;
const layout = city.city;
const bank = city.banks?.find((b) => b.tier === 1);
if (!layout || !layout.outskirts || !bank) throw new Error('the city has outskirts and banks');

describe('Ground', () => {
  it('tells the street, an upper floor, a crate and a kerb apart', () => {
    const ground = new Ground(plain);
    expect(ground.surfaceAt(30, 0, 30)).toBe('concrete');
    expect(ground.surfaceAt(0, 4, 0)).toBe('tile');
    expect(ground.surfaceAt(20, 1, 0)).toBe('metal');
    expect(ground.surfaceAt(-20, 0.15, 0)).toBe('concrete');
  });

  it('knows a bank’s floors room by room, and the roof as out of doors', () => {
    const ground = new Ground(city);
    const plan = BANK_LAYOUTS.get(1);
    const floors = (plan?.rooms ?? []).filter((r) => r.floor);
    expect(floors.length).toBeGreaterThan(1);
    const last = floors.at(-1);
    if (!plan || !last) throw new Error('bank 1 has rooms');
    const y = last.storey * plan.storeyHeight;
    expect(ground.floorAt({ x: bank.x + last.x, y, z: bank.z + last.z })).toBe(last.floor);
    const roof = plan.storeys * plan.storeyHeight;
    expect(ground.floorAt({ x: bank.x, y: roof, z: bank.z })).toBeUndefined();
    expect(ground.floorAt({ x: bank.x, y: 0, z: bank.z + 40 })).toBeUndefined();
  });

  it('has grass outside the town, boards on the pier and asphalt on the highway', () => {
    const ground = new Ground(city);
    const { pier, road } = layout.outskirts as NonNullable<typeof layout.outskirts>;
    expect(ground.surfaceAt((pier.minX + pier.maxX) / 2, 0, (pier.minZ + pier.maxZ) / 2)).toBe(
      'wood',
    );
    expect(ground.surfaceAt(20, 0, -road)).toBe('concrete');
    expect(ground.surfaceAt(20, 0, -road - 14)).toBe('grass');
    expect(ground.countryAt(0, 0)).toBe(0);
    expect(ground.countryAt(0, -road - 30)).toBeGreaterThan(0.9);
  });
});

describe('CityAcoustics', () => {
  const acoustics = new CityAcoustics(city);

  it('knows a street, a hall, a vault and the open country', () => {
    const line = layout.streetLinesX[2] as number;
    const between = ((layout.streetLinesZ[2] as number) + (layout.streetLinesZ[3] as number)) / 2;
    expect(acoustics.spaceAt({ x: line, y: 1.7, z: between })).toBe('street');
    expect(acoustics.spaceAt({ x: bank.x, y: 1.7, z: bank.z })).toBe('hall');
    expect(acoustics.spaceAt({ x: 60, y: 1.7, z: -layout.halfSize - 60 })).toBe('open');
    const plan = BANK_LAYOUTS.get(1);
    const vault = plan?.rooms?.find((r) => r.floor === 'steel');
    if (!plan || !vault) throw new Error('bank 1 has a vault');
    const y = vault.storey * plan.storeyHeight + 1.7;
    expect(acoustics.spaceAt({ x: bank.x + vault.x, y, z: bank.z + vault.z })).toBe('vault');
  });

  it('hears through walls dully, and freely down a street', () => {
    const line = layout.streetLinesX[2] as number;
    const from = { x: line, y: 1.7, z: -40 };
    expect(acoustics.walled(from, { x: line, y: 1.7, z: 20 })).toBe(false);
    expect(acoustics.walled({ x: bank.x, y: 1.7, z: bank.z }, { ...from, z: -20 })).toBe(true);
  });

  it('answers a clap longest in the open and most in a vault, and dies away everywhere', () => {
    const energy = (pcm: Float32Array) => pcm.reduce((sum, v) => sum + v * v, 0);
    const [open, , , vault] = SPACES.map((s) => answerOf(s)[0]) as [
      Float32Array,
      Float32Array,
      Float32Array,
      Float32Array,
    ];
    expect(open.length).toBeGreaterThan(vault.length);
    expect(energy(vault)).toBeGreaterThan(energy(open));
    for (const s of SPACES)
      for (const ear of answerOf(s)) expect(Math.abs(ear.at(-1) as number)).toBeLessThan(0.001);
  });
});
