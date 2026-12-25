import type { DataArrayTexture, DataTexture } from 'three';

/**
 * Lets go of a texture's pixels once the graphics chip has them.
 * Why: the surfaces, the cars and the crowd's poses are half a gigabyte that nothing reads again,
 * on laptops that may have 8 GB for everything. They are fetched afresh with the page if the chip ever loses them.
 */
export function dropCopyOnceUploaded(texture: DataArrayTexture | DataTexture): void {
  texture.onUpdate = () => {
    texture.onUpdate = null;
    texture.image.data = null;
  };
}
