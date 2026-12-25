import { ACESFilmicToneMapping } from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { biasTextures } from './mipBias';
import { makeShadersAside, makeShadersInTurns, type ShaderQueue } from './shaderQueue';
import { shareShaders } from './sharedShaders';

export interface GameRenderer {
  readonly renderer: WebGPURenderer;
  /** False in a browser without WebGPU: the same scene through WebGL 2, without the effects. */
  readonly effects: boolean;
  /** The shaders being made beside the game; none when they are made as they are needed. */
  readonly shaders?: ShaderQueue;
}

export interface RendererOptions {
  /** Draw straight to the screen, with the browser's own smoothing (small pages and `?fx=off`). */
  readonly plain?: boolean;
}

/** The little of the browser's WebGPU that is asked about here (not in TypeScript's own types yet). */
interface Gpu {
  requestAdapter(): Promise<{ info?: { isFallbackAdapter?: boolean } } | null>;
}

/** Whether a real graphics chip answers. One imitated by the processor is far too slow for the effects. */
export async function hasWebGpu(
  gpu: Gpu | undefined = (navigator as Navigator & { gpu?: Gpu }).gpu,
): Promise<boolean> {
  const adapter = await gpu?.requestAdapter().catch(() => null);
  return !!adapter && adapter.info?.isFallbackAdapter !== true;
}

/**
 * Opens the graphics chip (Phase 53). Pattern: Factory — Why: which of the two ways the browser
 * draws is decided here once, and nothing else in the game needs to ask.
 */
export async function createRenderer({
  plain = false,
}: RendererOptions = {}): Promise<GameRenderer> {
  const webGpu = await hasWebGpu();
  const effects = !plain && webGpu;
  const renderer = new WebGPURenderer({
    // With the effects on, the upscaler smooths the edges, and better.
    antialias: !effects,
    powerPreference: 'high-performance',
    forceWebGL: !webGpu,
  });
  // Bright light rolls off the way it does on film instead of clipping (54.1). The exposure follows the hour.
  renderer.toneMapping = ACESFilmicToneMapping;
  await renderer.init();
  shareShaders(renderer);
  if (effects) biasTextures(renderer);
  if (effects) return { renderer, effects, shaders: makeShadersAside(renderer) };
  return plain || webGpu
    ? { renderer, effects }
    : { renderer, effects, shaders: makeShadersInTurns(renderer) };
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
