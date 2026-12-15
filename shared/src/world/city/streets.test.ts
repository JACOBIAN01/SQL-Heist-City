import { describe, expect, it } from 'vitest';
import { citySettingsSchema, DEFAULT_CITY_SETTINGS } from '../../config/city';
import { bankFootprint } from '../bank/banks';
import { generateCity } from './generateCity';
import { DEFAULT_STREET_NAMES, placeAt, streetAt } from './streets';

const lines = { streetLinesX: [-100, 0, 100], streetLinesZ: [-100, 0, 100] };

describe('street names (51.1)', () => {
  it('names the avenue or the street you are nearest the middle of', () => {
    expect(streetAt(lines, 2, 40)).toBe('Ledger Avenue');
    expect(streetAt(lines, 40, -97)).toBe('Select Street');
    expect(streetAt(lines, 98, 104)).toBe('Mint Avenue');
    expect(streetAt(lines, 98, 101)).toBe('Index Street');
  });

  it('reuses names with a number when a city has more streets than names', () => {
    const many = Array.from({ length: 14 }, (_, i) => i * 10);
    expect(streetAt({ streetLinesX: many, streetLinesZ: [] }, 130, 0)).toBe(
      `${DEFAULT_STREET_NAMES.northSouth[1]} 2`,
    );
  });

  it('names a district and a street inside a generated city, and nothing outside it', () => {
    const city = generateCity(
      citySettingsSchema.parse({ ...DEFAULT_CITY_SETTINGS, seed: 'streets' }),
      bankFootprint,
    );
    const spawn = city.spawns[0];
    expect(spawn).toBeDefined();
    const place = placeAt(city, spawn?.x ?? 0, spawn?.z ?? 0);
    expect(city.districts.map((d) => d.name)).toContain(place?.district);
    expect(place?.street).toMatch(/ (Avenue|Street)/);
    expect(placeAt(city, city.halfSize + 50, 0)).toBeUndefined();
  });
});
