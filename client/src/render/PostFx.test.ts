import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { bloomStrength, PostFx } from './PostFx';

describe('bloomStrength', () => {
  it('blooms gently by day and more at night, when windows glow', () => {
    expect(bloomStrength(0)).toBeLessThan(0.3);
    expect(bloomStrength(1)).toBeGreaterThan(0.6);
    expect(bloomStrength(0.5)).toBeCloseTo((bloomStrength(0) + bloomStrength(1)) / 2);
    expect(bloomStrength(5)).toBe(bloomStrength(1));
  });
});

describe('PostFx', () => {
  it('without effects draws the scene as it is, with every pixel', () => {
    const render = vi.fn();
    const [scene, camera] = [new Scene(), new PerspectiveCamera()];
    const fx = new PostFx({ render } as unknown as WebGPURenderer, scene, camera, false);
    fx.setScale(0.5);
    fx.setNight(1);
    fx.render();
    expect(fx.scale).toBe(1);
    expect(render).toHaveBeenCalledWith(scene, camera);
  });
});
