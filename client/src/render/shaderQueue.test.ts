import type { WebGPURenderer } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { makeShadersAside } from './shaderQueue';

describe('makeShadersAside', () => {
  it('asks for shaders without waiting and counts those not ready yet', async () => {
    const ready: (() => void)[] = [];
    const pipelines = {
      updateForRender: (_: unknown): void => {
        throw new Error('the way that blocks');
      },
      getForRender: (thing: unknown, promises: Promise<unknown>[] | null) => {
        if (thing === 'new') promises?.push(new Promise<void>((resolve) => ready.push(resolve)));
      },
    };
    const queue = makeShadersAside({ _pipelines: pipelines } as unknown as WebGPURenderer);
    pipelines.updateForRender('new');
    pipelines.updateForRender('known');
    pipelines.updateForRender('new');
    expect(queue.waiting).toBe(2);
    ready[0]?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(queue.waiting).toBe(1);
  });
});
