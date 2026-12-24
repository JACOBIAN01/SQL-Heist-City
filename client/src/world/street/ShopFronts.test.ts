import { describe, expect, it } from 'vitest';
import { Scene } from 'three';
import type { LightGrid, StreetLight } from '../../render/LightGrid';
import { ShopFronts, shopsOpen } from './ShopFronts';
import type { Shopfront } from './planStreet';

const shops: Shopfront[] = Array.from({ length: 40 }, (_, i) => ({
  x: i * 6,
  z: 3,
  turn: 0,
  width: 5,
  name: i % 20,
  color: 0x27364a,
}));

describe('shopsOpen', () => {
  it('has every shop open in the day and few in the small hours', () => {
    expect(shopsOpen(12)).toBe(1);
    expect(shopsOpen(3)).toBeLessThan(0.25);
    for (let h = 0; h < 24; h += 0.25) {
      expect(shopsOpen(h)).toBeGreaterThan(0);
      expect(shopsOpen(h)).toBeLessThanOrEqual(1);
    }
  });
});

describe('ShopFronts', () => {
  const lightsAt = (night: number, hour: number): number => {
    const fronts = new ShopFronts(new Scene(), shops.length);
    fronts.place(shops);
    fronts.set(night, hour);
    const lights: StreetLight[] = [];
    fronts.shine({ add: (l: StreetLight) => lights.push(l) } as unknown as LightGrid);
    return lights.length;
  };

  it('lights the pavement at night, less of it once shops have closed', () => {
    expect(lightsAt(0, 12)).toBe(0);
    const evening = lightsAt(1, 19.5);
    expect(evening).toBe(shops.length * 2);
    const late = lightsAt(1, 3);
    expect(late).toBeLessThan(evening);
    // The signs stay on.
    expect(late).toBeGreaterThanOrEqual(shops.length);
  });
});
