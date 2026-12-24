import { WebGPURenderer } from 'three/webgpu';
import WebGPU from 'three/examples/jsm/capabilities/WebGPU.js';

export interface GameRenderer {
  readonly renderer: WebGPURenderer;
  /** False in a browser without WebGPU: the same scene through WebGL 2, without the effects. */
  readonly effects: boolean;
}

export interface RendererOptions {
  /** Draw straight to the screen, with the browser's own smoothing (small pages and `?fx=off`). */
  readonly plain?: boolean;
}

/**
 * Opens the graphics chip (Phase 53). Pattern: Factory — Why: which of the two ways the browser
 * draws is decided here once, and nothing else in the game needs to ask.
 */
export async function createRenderer({
  plain = false,
}: RendererOptions = {}): Promise<GameRenderer> {
  const effects = !plain && WebGPU.isAvailable();
  const renderer = new WebGPURenderer({
    // With the effects on, the upscaler smooths the edges, and better.
    antialias: !effects,
    powerPreference: 'high-performance',
    forceWebGL: !WebGPU.isAvailable(),
  });
  await renderer.init();
  return { renderer, effects };
}

interface Backends {
  readonly device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } };
  readonly gl?: WebGL2RenderingContext;
}

/** Resolves when the graphics chip has finished what it was given. */
export async function graphicsDone(renderer: WebGPURenderer): Promise<void> {
  const { device, gl } = renderer.backend as unknown as Backends;
  if (device) await device.queue.onSubmittedWorkDone();
  else gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
}

/** Lets a second picture be drawn within one screen refresh; effects otherwise run once per refresh. */
export function nextFrame(renderer: WebGPURenderer): void {
  (renderer as unknown as { _nodes: { nodeFrame: { update(): void } } })._nodes.nodeFrame.update();
}
