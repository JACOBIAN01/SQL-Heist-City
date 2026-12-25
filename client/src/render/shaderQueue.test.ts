import type { WebGPURenderer } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { FOR_LATER, makeShadersAside, makeShadersInTurns } from './shaderQueue';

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

  it('has the picture itself made first, then what is in view, then what is for later', async () => {
    const made: string[] = [];
    const ready: (() => void)[] = [];
    const device = {
      createRenderPipelineAsync: (wanted: { label: string }) => {
        made.push(wanted.label);
        return new Promise<void>((resolve) => ready.push(resolve));
      },
    };
    // Three.js uses one description for all, and empties it after asking.
    const wanted = { label: '' };
    const pipelines = {
      updateForRender: (_: unknown): void => undefined,
      getForRender: ({ name }: { name: string }, promises: Promise<unknown>[]) => {
        wanted.label = name;
        promises.push(device.createRenderPipelineAsync(wanted));
        wanted.label = 'emptied';
      },
    };
    const queue = makeShadersAside({
      _pipelines: pipelines,
      backend: { device },
    } as unknown as WebGPURenderer);
    const ask = (name: string, object: object) => pipelines.updateForRender({ name, object });
    for (let i = 0; i < 6; i++) ask(`busy ${i}`, {});
    ask('later', { userData: { [FOR_LATER]: true } });
    ask('seen', {});
    ask('picture', { isQuadMesh: true });
    expect(made).toHaveLength(6);
    expect([queue.waiting, queue.inView, queue.passes]).toEqual([9, 8, 1]);
    for (let i = 0; i < 3; i++) {
      ready[i]?.();
      await new Promise((resolve) => setTimeout(resolve));
    }
    expect(made.slice(6)).toEqual(['picture', 'seen', 'later']);
  });
});

describe('makeShadersInTurns', () => {
  it('makes all at once behind the loading screen, then about a second of them a frame', () => {
    let [frame, now] = [1, 0];
    const ready = new Set<unknown>();
    const drawn: unknown[] = [];
    const pipelines = {
      get: (thing: unknown) => (ready.has(thing) ? { pipeline: {} } : {}),
      updateForRender: (thing: unknown): void => {
        if (!ready.has(thing)) now += thing === 'huge' ? 5000 : 600;
        ready.add(thing);
        drawn.push(thing);
      },
    };
    const renderer = { _pipelines: pipelines } as unknown as WebGPURenderer;
    const queue = makeShadersInTurns(
      renderer,
      () => frame,
      () => now,
    );
    pipelines.updateForRender('first');
    pipelines.updateForRender('second');
    pipelines.updateForRender('third');
    expect(ready.size).toBe(3);
    queue.startPlaying?.();
    frame++;
    const draw = () => {
      drawn.length = 0;
      for (const thing of ['huge', 'a', 'b', 'c']) pipelines.updateForRender(thing);
      return [drawn.join(' '), queue.inView];
    };
    expect(draw()).toEqual(['huge', 3]);
    frame++;
    expect(draw()).toEqual(['huge a b', 1]);
    frame++;
    expect(draw()).toEqual(['huge a b c', 0]);
  });
});
