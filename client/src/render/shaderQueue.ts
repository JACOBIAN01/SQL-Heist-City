import type { WebGPURenderer } from 'three/webgpu';

/** The part of Three.js that turns shaders into something the graphics chip runs. */
interface Pipelines {
  updateForRender(renderObject: unknown): void;
  getForRender(renderObject: unknown, promises: Promise<unknown>[] | null): unknown;
}

/** What the graphics driver is told about a shader. Three.js empties it right after asking. */
interface Wanted {
  multisample?: object;
}

interface Device {
  createRenderPipelineAsync(wanted: Wanted): Promise<unknown>;
}

export interface ShaderQueue {
  /** Shaders the graphics driver is still working on. */
  readonly waiting: number;
  /** Those of them that something in view, or the picture itself, waits for. */
  readonly inView: number;
  /** Those of them that are passes over the whole picture (or over the sky's). */
  readonly passes: number;
}

/** Shaders the driver works on at once: it has no order of its own, so the rest wait here. */
const AT_ONCE = 6;

/** Set on a thing that is drawn only to have its shader ready for later (WarmUp). */
export const FOR_LATER = 'shaderForLater';

/**
 * Who goes first: the passes that put the picture on the screen, without which nothing shows; then
 * what is in view; then what may come into view.
 */
const LINES = 3;
const LATER = 2;
function lineOf(renderObject: unknown): number {
  const { object } = (renderObject ?? {}) as {
    object?: { isQuadMesh?: boolean; userData?: Record<string, unknown> };
  };
  if (object?.isQuadMesh) return 0;
  return object?.userData?.[FOR_LATER] ? LATER : 1;
}

/**
 * Has the graphics driver make shaders beside the game instead of in its way. Why: on a first
 * visit nothing is stored yet, and the driver needs 10 to 20 seconds for all of them; asked the
 * usual way, the page stands still that long. Three.js leaves a thing out until its shader is ready.
 * Pattern: Priority queue — Why: the picture's own passes are asked for last, and shown first.
 */
export function makeShadersAside(renderer: WebGPURenderer): ShaderQueue {
  const { _pipelines: pipelines, backend } = renderer as unknown as {
    _pipelines: Pipelines;
    backend?: { device?: Device };
  };
  const queue = { waiting: 0, inView: 0, passes: 0 };
  const asked: Promise<unknown>[] = [];
  let line = 1;
  if (backend?.device) inOrder(backend.device, () => line);
  pipelines.updateForRender = (renderObject) => {
    line = lineOf(renderObject);
    pipelines.getForRender(renderObject, asked);
    const seen = line < LATER ? 1 : 0;
    const pass = line === 0 ? 1 : 0;
    line = 1;
    if (asked.length === 0) return;
    const done = () => {
      queue.waiting--;
      queue.inView -= seen;
      queue.passes -= pass;
    };
    for (let p = asked.pop(); p; p = asked.pop()) {
      queue.waiting++;
      queue.inView += seen;
      queue.passes += pass;
      void p.then(done, done);
    }
  };
  return queue;
}

function inOrder(device: Device, lineNow: () => number): void {
  const make = device.createRenderPipelineAsync.bind(device);
  const lines = Array.from({ length: LINES }, (): (() => Promise<unknown>)[] => []);
  let busy = 0;
  const next = () => {
    while (busy < AT_ONCE) {
      const start = lines.find((l) => l.length > 0)?.shift();
      if (!start) return;
      busy++;
      void start().finally(() => {
        busy--;
        next();
      });
    }
  };
  device.createRenderPipelineAsync = (wanted) => {
    const kept = { ...wanted };
    if (wanted.multisample) kept.multisample = { ...wanted.multisample };
    return new Promise((resolve, reject) => {
      lines[lineNow()]?.push(() => make(kept).then(resolve, reject));
      next();
    });
  };
}
