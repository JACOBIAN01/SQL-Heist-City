import { describe, expect, it } from 'vitest';
import { DataArrayTexture } from 'three';
import { dropCopyOnceUploaded } from './dropCopy';

describe('dropCopyOnceUploaded', () => {
  it('keeps the pixels until they are uploaded, and the size for good', () => {
    const texture = new DataArrayTexture(new Uint8Array(4 * 4 * 4 * 2), 4, 4, 2);
    dropCopyOnceUploaded(texture);
    expect(texture.image.data).not.toBeNull();
    texture.onUpdate?.(texture); // what the renderer calls after the upload
    expect(texture.image.data).toBeNull();
    expect(texture.image).toMatchObject({ width: 4, height: 4, depth: 2 });
  });
});
