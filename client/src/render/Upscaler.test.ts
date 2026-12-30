import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, RenderTarget, type Texture } from 'three';
import type * as Three from 'three/webgpu';
import type { NodeFrame, Renderer } from 'three/webgpu';
import { texture } from 'three/tsl';
import { Upscaler } from './Upscaler';

interface Inside {
  readonly last: { value: Texture };
  _textureNode: { value: Texture };
  _resolveMaterial: object;
}

const drawn: { to: Texture; material: string; reads: Texture }[] = [];
let inside: Inside;
let target: RenderTarget | null = null;

vi.mock('three/webgpu', async (load) => {
  const three = await load<typeof Three>();
  class QuadMesh extends three.QuadMesh {
    override render(): void {
      const { name } = this.material as { name: string };
      drawn.push({ to: target?.texture as Texture, material: name, reads: inside.last.value });
    }
  }
  const RendererUtils = {
    resetRendererState: () => ({}),
    restoreRendererState: () => undefined,
  };
  return { ...three, QuadMesh, RendererUtils };
});

describe('Upscaler', () => {
  it('reads the picture it made a frame ago, without ever copying it', () => {
    const scene = new RenderTarget(80, 50);
    const see = () => texture(scene.texture);
    const up = new Upscaler(see(), see(), see(), new PerspectiveCamera());
    inside = up as unknown as Inside;
    const copies: Texture[] = [];
    const renderer = {
      getDrawingBufferSize: (v: { set(x: number, y: number): object }) => v.set(100, 60),
      setRenderTarget: (t: RenderTarget | null) => (target = t),
      initRenderTarget: () => undefined,
      copyTextureToTexture: (from: Texture) => copies.push(from),
    } as unknown as Renderer;
    const shown: Texture[] = [];
    for (let i = 0; i < 4; i++) {
      up.updateBefore({ renderer } as NodeFrame);
      shown.push(inside._textureNode.value);
    }
    const made = drawn.filter((d) => d.material === 'TAAU.resolve');
    expect(made).toHaveLength(4);
    for (const [i, d] of made.entries()) {
      expect(d.to).toBe(shown[i]);
      expect(d.reads).not.toBe(d.to);
      if (i > 0) expect(d.reads).toBe(shown[i - 1]);
    }
    expect(copies.every((t) => !shown.includes(t))).toBe(true);
    // Three.js would not notice the change between two textures of the same version.
    expect(shown[0]?.version).not.toBe(shown[1]?.version);
  });
});
