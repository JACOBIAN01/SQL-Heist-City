import { describe, expect, it } from 'vitest';
import { Scene, type Mesh } from 'three';
import { Tracers } from './Tracers';

const p = (x: number) => ({ x, y: 0, z: 0 });

describe('Tracers', () => {
  it('flies a bullet to where it ended, no further, and then it is gone', () => {
    const scene = new Scene();
    const tracers = new Tracers(scene, 4);
    tracers.add(p(0), p(40));
    const { array } = (
      (scene.children[0] as Mesh).geometry.getAttribute('aA') as unknown as {
        data: { array: Float32Array };
      }
    ).data;
    const heads: number[] = [];
    for (let i = 0; i < 12; i++) {
      tracers.update(1 / 60);
      if (tracers.activeCount) heads.push(array[4] as number);
    }
    expect(heads.length).toBeGreaterThan(4);
    expect(heads[0]).toBeLessThan(10);
    expect(Math.max(...heads)).toBe(40);
    expect(tracers.activeCount).toBe(0);
  });

  it('shows even a shot right up against a wall', () => {
    const tracers = new Tracers(new Scene(), 4);
    tracers.add(p(0), p(0.5));
    tracers.update(1 / 60);
    expect(tracers.activeCount).toBe(1);
  });

  it('is one draw call and never more bullets than the pool', () => {
    const scene = new Scene();
    const tracers = new Tracers(scene, 3);
    for (let i = 0; i < 20; i++) tracers.add(p(0), p(30 + i));
    tracers.update(0.01);
    expect(scene.children).toHaveLength(1);
    expect(tracers.activeCount).toBe(3);
  });
});
