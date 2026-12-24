import { describe, expect, it } from 'vitest';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { hollowMap, letItRain, wetter } from './wetGround';

describe('wetter', () => {
  it('soaks the streets in under a minute of rain, and dries them slowly', () => {
    let wet = 0;
    for (let s = 0; s < 30; s++) wet = wetter(wet, 1, 1);
    expect(wet).toBe(1);
    for (let s = 0; s < 30; s++) wet = wetter(wet, 0, 1);
    expect(wet).toBeGreaterThan(0.6);
    for (let s = 0; s < 120; s++) wet = wetter(wet, 0, 1);
    expect(wet).toBe(0);
  });

  it('takes longer in light rain', () => {
    expect(wetter(0, 0.3, 5)).toBeLessThan(wetter(0, 1, 5));
  });
});

describe('hollowMap', () => {
  it('repeats without a seam', () => {
    const size = 64;
    const map = hollowMap(size);
    let inside = 0;
    let across = 0;
    for (let y = 0; y < size; y++) {
      inside += Math.abs((map[10 + size * y] ?? 0) - (map[11 + size * y] ?? 0));
      across += Math.abs((map[size - 1 + size * y] ?? 0) - (map[size * y] ?? 0));
    }
    expect(across).toBeLessThan(inside * 2);
  });
});

describe('letItRain', () => {
  it('builds on what the material already has', () => {
    const m = letItRain(new MeshStandardNodeMaterial({ roughness: 0.9 }));
    expect(m.colorNode).not.toBeNull();
    expect(m.roughnessNode).not.toBeNull();
    expect(m.normalNode).not.toBeNull();
  });
});
