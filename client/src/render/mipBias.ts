import type { Texture } from 'three';
import type { Node, WebGPURenderer } from 'three/webgpu';
import { uniform } from 'three/tsl';

/** Sharper still than the finished picture's own size asks for: the upscaler evens out the rest. */
const EXTRA = -0.5;

/**
 * Which size of its picture a surface takes when the scene is drawn with `scale` of the finished
 * picture's dots per side: the one that suits the finished picture, not the small one.
 */
export const biasFor = (scale: number): number =>
  Math.log2(Math.min(1, Math.max(0.1, scale))) + EXTRA;

const bias = uniform(0);
/** The same as a factor, for shaders that say themselves how fast their picture goes by (`grad`). */
export const mipStep = uniform(1);

export function setMipBias(value: number): void {
  bias.value = value;
  mipStep.value = 2 ** value;
}

interface Builder {
  readonly shaderStage: string;
  generateTexture(texture: Texture, property: string, uv: string, ...more: unknown[]): string;
  generateTextureBias(
    texture: Texture,
    property: string,
    uv: string,
    bias: string,
    ...more: unknown[]
  ): string;
}
interface Backend {
  createNodeBuilder(...args: unknown[]): Builder;
}

/**
 * Makes every surface read its picture with the bias above.
 * Why here and not in each material: there are some thirty, a new one would forget it, and WebGPU
 * has no such setting on the picture itself.
 */
export function biasTextures(renderer: WebGPURenderer): void {
  const backend = renderer.backend as unknown as Backend;
  const create = backend.createNodeBuilder.bind(backend);
  backend.createNodeBuilder = (...args) => {
    const builder = create(...args);
    const plain = builder.generateTexture.bind(builder);
    builder.generateTexture = (texture, property, uv, ...more) => {
      const sized = texture.generateMipmaps || (texture.mipmaps?.length ?? 0) > 1;
      if (!sized || builder.shaderStage !== 'fragment')
        return plain(texture, property, uv, ...more);
      const by = (bias as unknown as Node).build(builder as never, 'float') as unknown as string;
      return builder.generateTextureBias(texture, property, uv, by, ...more);
    };
    return builder;
  };
}
