import { describe, expect, it } from 'vitest';
import { SeededRng, type Rect } from '@heist/shared';
import type { Turn } from '../plan';
import type { HouseSide } from './house';
import { POSTERS, withAdverts } from './planAdverts';

const RECT = { minX: 0, maxX: 16, minZ: 0, maxZ: 14 };
const side = (turn: Turn, over: Partial<HouseSide> = {}): HouseSide => ({
  turn,
  street: false,
  hiddenStoreys: 0,
  shops: [],
  ...over,
});
const many = (storeys: number, district = 'docks', others: Rect[] = []) =>
  Array.from({ length: 200 }, (_, i) =>
    withAdverts(
      [side(0, { street: true }), side(1), side(2, { hiddenStoreys: 3 }), side(3)],
      RECT,
      storeys,
      district,
      others,
      new SeededRng(`a-${i}`),
    ),
  );

describe('withAdverts', () => {
  it('stands boards over the street and paints walls beside it', () => {
    const houses = many(4);
    const boards = houses.flat().filter((s) => s.board);
    const murals = houses.flat().filter((s) => s.mural);
    expect(boards.length).toBeGreaterThan(30);
    expect(murals.length).toBeGreaterThan(30);
    expect(boards.every((s) => s.street)).toBe(true);
    expect(murals.every((s) => !s.street && s.hiddenStoreys === 0)).toBe(true);
    for (const h of houses) {
      expect(h.filter((s) => s.board).length).toBeLessThan(2);
      expect(h.filter((s) => s.mural).length).toBeLessThan(2);
    }
  });

  it('keeps them within the wall, and within the posters there are', () => {
    for (const s of many(4).flat())
      for (const a of [s.board, s.mural]) {
        if (!a) continue;
        expect(a.middle - a.width / 2).toBeGreaterThan(0);
        expect(POSTERS[a.poster]).toBeDefined();
      }
  });

  it('paints no wall that a neighbour stands right in front of', () => {
    const near = { minX: 19, maxX: 30, minZ: 0, maxZ: 14 };
    const turns = new Set(
      many(4, 'docks', [near])
        .flat()
        .flatMap((s) => (s.mural ? s.turn : [])),
    );
    const all = new Set(
      many(4)
        .flat()
        .flatMap((s) => (s.mural ? s.turn : [])),
    );
    expect(all.size).toBe(2);
    expect(turns.size).toBe(1);
  });

  it('leaves tall houses and unknown districts alone', () => {
    expect(
      many(12)
        .flat()
        .some((s) => s.board ?? s.mural),
    ).toBe(false);
    expect(
      many(4, 'nowhere')
        .flat()
        .some((s) => s.board ?? s.mural),
    ).toBe(false);
  });
});
