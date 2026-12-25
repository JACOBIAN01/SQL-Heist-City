import { describe, expect, it } from 'vitest';
import { seaLines, SHAPED } from './sea';

describe('seaLines', () => {
  const { xs, zs } = seaLines(300);

  it('runs in order from the beach to the far shore', () => {
    for (const line of [xs, zs])
      for (let i = 1; i < line.length; i++)
        expect((line[i] ?? 0) - (line[i - 1] ?? 0)).toBeGreaterThanOrEqual(0);
    expect(zs[0]).toBeLessThan(0);
    expect(zs.at(-1)).toBeGreaterThan(SHAPED * 2);
  });

  it('is fine enough where waves break, and cheap as a whole', () => {
    const breaking = zs.filter((z) => z >= 0 && z < 20);
    for (let i = 1; i < breaking.length; i++)
      expect((breaking[i] ?? 0) - (breaking[i - 1] ?? 0)).toBeLessThan(0.6);
    expect(xs.length * zs.length * 2).toBeLessThan(80_000);
  });
});
