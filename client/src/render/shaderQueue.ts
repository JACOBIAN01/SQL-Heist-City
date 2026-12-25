import type { WebGPURenderer } from 'three/webgpu';

/** The part of Three.js that turns shaders into something the graphics chip runs. */
interface Pipelines {
  get(renderObject: unknown): { pipeline?: unknown };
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
  /** The loading screen is gone: from now on shaders may not hold up the game. */
  startPlaying?(): void;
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

/**
 * New shaders a frame. Counted and not timed: the processor does the work, about a third of a second
 * each, only when the frame is drawn, long after the page was told that the shader is ready.
 */
const A_TURN = 2;

/**
 * Makes shaders a few a frame once you play, and leaves out what still waits for its own. Why: without
 * a graphics chip the processor makes them, and WebGL there cannot make them beside the game. In one
 * go the page stands still so long that the server takes the player for gone. Behind the loading
 * screen nobody is waiting for the page, and all at once is quicker.
 */
export function makeShadersInTurns(
  renderer: WebGPURenderer,
  /** The same all through one frame. */
  frameNow: () => unknown = () => document.timeline.currentTime,
): ShaderQueue {
  const { _pipelines: pipelines } = renderer as unknown as { _pipelines: Pipelines };
  const make = pipelines.updateForRender.bind(pipelines);
  let frame: unknown;
  let made = 0;
  let left = 0;
  let playing = false;
  pipelines.updateForRender = (renderObject) => {
    if (frame !== frameNow()) {
      frame = frameNow();
      made = left = 0;
    }
    if (pipelines.get(renderObject).pipeline) return make(renderObject);
    if (playing && made >= A_TURN) {
      left++;
      return;
    }
    made++;
    make(renderObject);
  };
  return {
    get waiting() {
      return left;
    },
    get inView() {
      return left;
    },
    passes: 0,
    startPlaying: () => void (playing = true),
  };
}
