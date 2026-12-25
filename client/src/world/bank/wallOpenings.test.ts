import { describe, expect, it } from 'vitest';
import { BANK_LAYOUTS } from '@heist/shared';
import { WINDOW, wallSpots } from './wallOpenings';

describe('wallSpots', () => {
  const banks = [...BANK_LAYOUTS.values()];
  const inRoom = (b: (typeof banks)[number], storey: number, x: number, z: number) =>
    (b.rooms ?? []).findLast(
      (r) =>
        r.storey === storey && Math.abs(x - r.x) <= r.width / 2 && Math.abs(z - r.z) <= r.depth / 2,
    );

  it.each(banks.map((b) => [b.name, b] as const))(
    'gives %s windows, but none in its vault',
    (_n, b) => {
      const spots = wallSpots(b, { tier: b.tier, x: 0, z: 0 });
      expect(spots.filter((s) => s.kind === 'window').length).toBeGreaterThan(b.storeys * 4);
      for (const { wall, along, storey } of spots) {
        const x = wall.alongX ? along : wall.fixed + wall.n[0] * 0.3;
        const z = wall.alongX ? wall.fixed + wall.n[1] * 0.3 : along;
        expect(inRoom(b, storey, x, z)?.walls).not.toBe('steel');
      }
    },
  );

  it('keeps windows clear of the street door and of each other', () => {
    for (const b of banks) {
      const front = wallSpots(b, { tier: b.tier, x: 0, z: 0 }).filter(
        (s) => s.storey === 0 && s.wall.n[1] === -1 && s.kind === 'window',
      );
      for (const s of front)
        expect(Math.abs(s.along - b.entrance.x)).toBeGreaterThan(
          (b.entrance.width + WINDOW.width) / 2,
        );
      const along = front.map((s) => s.along).sort((p, q) => p - q);
      along.slice(1).forEach((u, i) => expect(u - (along[i] ?? 0)).toBeGreaterThan(WINDOW.width));
    }
  });
});
