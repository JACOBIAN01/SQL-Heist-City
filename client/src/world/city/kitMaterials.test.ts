import { describe, expect, it } from 'vitest';
import { DataArrayTexture, SRGBColorSpace, Texture } from 'three';
import type { TextureNode } from 'three/webgpu';
import { createKitMaterials, layerRoughness, layersTexture, setNightGlow } from './kitMaterials';

describe('layersTexture', () => {
  it('wraps a stacked RGBA strip as an sRGB texture array that tiles', () => {
    const t = layersTexture(new Uint8Array(4 * 4 * 4 * 3), 4, 3);
    expect(t).toBeInstanceOf(DataArrayTexture);
    expect(t.image.depth).toBe(3);
    expect(t.image.width).toBe(4);
    expect(t.colorSpace).toBe(SRGBColorSpace);
    expect(t.generateMipmaps).toBe(true);
  });

  it('refuses a strip of the wrong size (e.g. RGB instead of RGBA)', () => {
    expect(() => layersTexture(new Uint8Array(4 * 4 * 3 * 3), 4, 3)).toThrow(/expected/);
  });
});

describe('createKitMaterials', () => {
  const layers = layersTexture(new Uint8Array(4 * 4 * 4), 4, 1);
  const { opaque, decal } = createKitMaterials(layers, new Texture());

  it('takes its colour from the texture array instead of a plain map', () => {
    expect(opaque.map).toBeNull();
    const samples: TextureNode[] = [];
    opaque.colorNode?.traverse((n) => {
      if ((n as TextureNode).value === layers) samples.push(n as TextureNode);
    });
    expect(samples.some((t) => t.depthNode !== null)).toBe(true);
  });

  it('blends decals over the road', () => {
    expect(decal.transparent).toBe(true);
    expect(decal.depthWrite).toBe(false);
    expect(decal.polygonOffset).toBe(true);
    expect(decal.polygonOffsetFactor).toBeLessThan(0);
    expect(decal.map?.flipY).toBe(false);
  });
});

describe('night glow', () => {
  const layers = layersTexture(new Uint8Array(4 * 4 * 4), 4, 1);

  it('follows the hour, between day and night', () => {
    const kit = createKitMaterials(layers, new Texture(), { lit: [13, 14], dark: 15 });
    expect(kit.opaque.emissiveNode).not.toBeNull();
    setNightGlow(kit, 0.7, 19);
    expect(kit.nightGlow.value).toBe(0.7);
    const evening = kit.awake.value;
    setNightGlow(kit, 3, 3);
    expect(kit.awake.value).toBeLessThan(evening / 3);
    expect(kit.nightGlow.value).toBe(1);
  });
});

describe('layerRoughness', () => {
  it('makes windows smooth as glass, and what it does not know rough', () => {
    const [glass, brick, unknown] = layerRoughness(['interior1', 'brick', 'moss']);
    expect(glass).toBeLessThan(0.1);
    expect(brick).toBeGreaterThan(0.8);
    expect(unknown).toBe(brick);
  });
});
