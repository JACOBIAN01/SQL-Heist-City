import { describe, expect, it } from 'vitest';
import { interestSettingsSchema } from '@heist/shared';
import { CarInterest } from './CarInterest';

const cars = new CarInterest(interestSettingsSchema.parse({}));
const traffic = { id: 3, occupied: false };
const driven = { id: 3, occupied: true };

describe('CarInterest', () => {
  it('sends traffic close by every tick, and less often the further away it is', () => {
    expect([10, 40, 60, 90, 150, 200].map((d) => cars.every(traffic, d))).toEqual([
      1, 1, 3, 3, 5, 5,
    ]);
    expect(cars.every(traffic, 201)).toBeUndefined();
  });

  it('sends a car with people in it as often as people on foot', () => {
    expect([10, 60, 61, 120, 121, 200].map((d) => cars.every(driven, d))).toEqual([
      1, 1, 2, 2, 4, 4,
    ]);
    expect(cars.every(driven, 201)).toBeUndefined();
  });

  it('gives every car one turn in each round, and spreads the turns over the ticks', () => {
    const turns = (id: number) =>
      [0, 1, 2, 3, 4].filter((tick) => cars.due({ id, occupied: false }, 5, tick));
    const all = [1, 2, 3, 4, 5].map(turns);
    for (const t of all) expect(t).toHaveLength(1);
    expect(new Set(all.flat()).size).toBe(5);
  });
});
