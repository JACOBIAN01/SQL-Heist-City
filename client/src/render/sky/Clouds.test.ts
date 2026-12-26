import { describe, expect, it } from 'vitest';
import { Vector3, type RenderTarget } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { Clouds } from './Clouds';

describe('Clouds', () => {
  /** As much of a renderer as is asked for here; tells what is drawn, and into which strip. */
  function fake() {
    const drawn: { name: string; strip: boolean; from: number; high: number }[] = [];
    let target: RenderTarget | null = null;
    let strip = false;
    const known: Record<string, unknown> = {
      getScissorTest: () => strip,
      setScissorTest: (on: boolean) => (strip = on),
      getRenderTarget: () => target,
      setRenderTarget: (t: RenderTarget | null) => (target = t),
      render: (quad: { material: { name: string } }) =>
        drawn.push({
          name: quad.material.name,
          strip,
          from: target?.scissor.y ?? -1,
          high: target?.scissor.w ?? -1,
        }),
    };
    const renderer = new Proxy(known, {
      get: (o, name: string) => (name in o ? o[name] : () => undefined),
    }) as unknown as WebGPURenderer;
    return { renderer, drawn, scissorTest: () => strip };
  }

  it('draws one strip of the sky a frame, and the renderer keeps to it', () => {
    const { renderer, drawn, scissorTest } = fake();
    const clouds = new Clouds();
    const frame = () => clouds.update(renderer, 0.5, new Vector3(0, 1, 0), 0.016, false);
    frame(); // asks for the shaders
    drawn.length = 0;
    for (let i = 0; i < 5; i++) frame();
    expect(drawn).toHaveLength(5);
    for (const [i, d] of drawn.entries()) {
      expect(d).toMatchObject({ name: 'clouds', strip: true });
      expect(d.high).toBeLessThan(100);
      if (i) expect(d.from).toBe((drawn[i - 1]?.from ?? 0) + d.high);
    }
    // What is drawn next is drawn whole.
    expect(scissorTest()).toBe(false);
  });
});
