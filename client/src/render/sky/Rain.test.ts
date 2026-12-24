import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { Splashes } from './Rain';

describe('Splashes', () => {
  it('land on what lies below, only while it rains, and are gone in a moment', () => {
    const asked: number[] = [];
    const s = new Splashes((_x, y) => {
      asked.push(y);
      return 0;
    });
    const camera = new PerspectiveCamera();
    camera.position.set(5, 1.6, 5);
    s.update(0, 1, 0.016, camera);
    expect(s.mesh.visible).toBe(false);
    expect(asked).toHaveLength(0);
    for (let i = 0; i < 30; i++) s.update(1, 1 + i * 0.016, 0.016, camera);
    expect(s.alive(1.48)).toBeGreaterThan(200);
    expect(asked.every((y) => y > 10)).toBe(true);
    expect(s.alive(3)).toBe(0);
  });
});
