import { describe, expect, it } from 'vitest';
import { cloudNoise } from './cloudNoise';

describe('cloudNoise', () => {
  const size = 32;
  const noise = cloudNoise(size);
  const shape = (x: number, y: number, z: number) => noise[(x + size * (y + size * z)) * 2] ?? 0;

  it('is the same every time', () => {
    expect(cloudNoise(size)).toEqual(noise);
  });

  it('has both clear sky and thick cloud in it', () => {
    const all = Array.from({ length: size ** 3 }, (_, i) => noise[i * 2] ?? 0).sort(
      (a, b) => a - b,
    );
    expect(all[Math.floor(all.length * 0.1)]).toBeLessThan(60);
    expect(all[Math.floor(all.length * 0.95)]).toBeGreaterThan(130);
  });

  it('repeats without a seam', () => {
    let inside = 0;
    let across = 0;
    for (let y = 0; y < size; y++)
      for (let z = 0; z < size; z++) {
        inside += Math.abs(shape(10, y, z) - shape(11, y, z));
        across += Math.abs(shape(size - 1, y, z) - shape(0, y, z));
      }
    expect(across).toBeLessThan(inside * 1.6);
  });
});
