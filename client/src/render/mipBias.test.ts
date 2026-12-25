import { describe, expect, it, vi } from 'vitest';
import type { WebGPURenderer } from 'three/webgpu';
import { biasFor, biasTextures, mipStep, setMipBias } from './mipBias';

describe('the size of picture a surface takes', () => {
  it('suits the finished picture, not the smaller one that is drawn', () => {
    expect(biasFor(1)).toBe(-0.5);
    expect(biasFor(0.5)).toBe(-1.5);
    expect(biasFor(0)).toBeGreaterThan(-5);
    setMipBias(-1);
    expect(mipStep.value).toBe(0.5);
  });

  it('leaves alone what has only one size, and shaders that are not for colour', () => {
    const made = {
      shaderStage: 'fragment',
      generateTexture: vi.fn(() => 'plain'),
      generateTextureBias: vi.fn(() => 'biased'),
    };
    const backend = { createNodeBuilder: () => made };
    biasTextures({ backend } as unknown as WebGPURenderer);
    const builder = backend.createNodeBuilder() as unknown as {
      generateTexture(t: object, property: string, uv: string): string;
    };
    expect(builder.generateTexture({ generateMipmaps: false, mipmaps: [] }, 't', 'uv')).toBe(
      'plain',
    );
    made.shaderStage = 'vertex';
    expect(builder.generateTexture({ generateMipmaps: true, mipmaps: [] }, 't', 'uv')).toBe(
      'plain',
    );
    expect(made.generateTextureBias).not.toHaveBeenCalled();
  });
});
