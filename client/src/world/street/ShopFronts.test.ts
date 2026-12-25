import { describe, expect, it } from 'vitest';
import { Scene } from 'three';
import type { LightGrid, StreetLight } from '../../render/LightGrid';
import { ShopFronts, frontPart, shopsOpen } from './ShopFronts';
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

describe('frontPart', () => {
  it('knows the door, the two windows, the lights over them and the frames between', () => {
    // 4.05 m wide with its door on the right: 1.05 of door, then two windows of 1.5.
    const at = (x: number, y: number) => frontPart(4.05, true, x, y);
    expect(at(1.5, 1.2)).toMatchObject({ is: 'glass', pane: 0 });
    expect(at(0.2, 1.2)).toMatchObject({ is: 'glass', pane: 1 });
    expect(at(-1.3, 1.2)).toMatchObject({ is: 'glass', pane: 2 });
    expect(at(-1.3, 2.4)).toMatchObject({ is: 'glass', pane: 5 });
    expect(at(-1.3, 0.2).is).toBe('frame'); // the wall under the window
    expect(at(0.97, 1.2).is).toBe('frame'); // the post beside the door
    expect(frontPart(4.05, false, -1.5, 1.2)).toMatchObject({ is: 'glass', pane: 0 });
  });
});

describe('a shop front in the way of a bullet (62.3)', () => {
  const fronts = new ShopFronts(new Scene(), shops.length);
  fronts.place(shops);
  const shoot = (x: number, y: number) => fronts.strike({ x, y, z: 5 }, { x: 0, y: 0, z: -1 }, 4);

  it('is hit on its face, and its windows break one by one', () => {
    const hit = [-1.5, 0, 1.4].flatMap((x) => shoot(x, 1.2) ?? []).find((h) => h.pane);
    expect(hit?.z).toBeCloseTo(3.16);
    expect(hit?.stuff).toBe('glass');
    hit?.pane?.setBroken(true);
    expect(shoot(hit?.x ?? 0, 1.2)?.pane?.broken).toBe(true);
    const whole = fronts.panesNear({ x: 0, y: 1, z: 4 }, 3);
    expect(whole).toHaveLength(5);
    // Walking away and back does not mend it.
    fronts.place(shops.slice(5));
    fronts.place(shops);
    expect(fronts.panesNear({ x: 0, y: 1, z: 4 }, 3)).toHaveLength(5);
  });

  it('is not there from behind, over it or beside it', () => {
    expect(fronts.strike({ x: 0, y: 1, z: 1 }, { x: 0, y: 0, z: 1 }, 4)).toBeUndefined();
    expect(shoot(0, 3)).toBeUndefined();
    expect(shoot(3, 1)).toBeUndefined();
  });
});
