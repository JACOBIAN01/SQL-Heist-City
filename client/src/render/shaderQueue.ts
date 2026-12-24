import type { WebGPURenderer } from 'three/webgpu';

/** The part of Three.js that turns shaders into something the graphics chip runs. */
interface Pipelines {
  updateForRender(renderObject: unknown): void;
  getForRender(renderObject: unknown, promises: Promise<unknown>[] | null): unknown;
}

export interface ShaderQueue {
  /** Shaders the graphics driver is still working on. */
  readonly waiting: number;
}

/**
 * Has the graphics driver make shaders beside the game instead of in its way. Why: on a first
 * visit nothing is stored yet, and the driver needs 10 to 20 seconds for all of them; asked the
 * usual way, the page stands still that long. Three.js leaves a thing out until its shader is ready.
 */
export function makeShadersAside(renderer: WebGPURenderer): ShaderQueue {
  const pipelines = (renderer as unknown as { _pipelines: Pipelines })._pipelines;
  const queue = { waiting: 0 };
  const asked: Promise<unknown>[] = [];
  const done = () => void queue.waiting--;
  pipelines.updateForRender = (renderObject) => {
    pipelines.getForRender(renderObject, asked);
    for (let p = asked.pop(); p; p = asked.pop()) {
      queue.waiting++;
      void p.then(done, done);
    }
  };
  return queue;
}
