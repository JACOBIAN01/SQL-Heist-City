import type { Mesh, MeshStandardMaterial, Object3D, SkinnedMesh, Texture } from 'three';
import { markTop } from './DressedLook';

/** The pictures of a person that come in a finer version. */
const PICTURES = ['map', 'normalMap', 'roughnessMap'] as const;

/**
 * Gives a body the skin and the pictures of a finer copy of itself, where it stands: everybody who
 * wears it, whatever they are doing and whatever they put on, is sharper from the next frame.
 * Why not a new body: twenty people would each lose their pose, their gun and their mask for it.
 */
export function sharpen(body: Object3D, finer: Object3D): void {
  const theirs = new Map<string, Mesh>();
  finer.traverse((n) => (n as Mesh).isMesh && theirs.set(n.name, n as Mesh));
  const done = new Set<Texture>();
  body.traverse((n) => {
    const mesh = n as Mesh;
    const other = mesh.isMesh ? theirs.get(mesh.name) : undefined;
    if (!other) return;
    const { geometry } = mesh;
    const marked = geometry.hasAttribute('region');
    for (const [name, a] of Object.entries(other.geometry.attributes))
      geometry.setAttribute(name, a);
    geometry.setIndex(other.geometry.index);
    geometry.boundingSphere = geometry.boundingBox = null;
    // Somebody wears an earned colour: which vertex is cloth has to be known of the new skin too.
    if (marked) {
      geometry.deleteAttribute('region');
      markTop(mesh as SkinnedMesh);
    }
    const [own, fine] = [mesh.material, other.material] as MeshStandardMaterial[];
    for (const picture of PICTURES) {
      const [old, better] = [own?.[picture], fine?.[picture]];
      if (!old || !better || done.has(old)) continue;
      done.add(old);
      // The size differs, so the card has to forget the old one first.
      old.dispose();
      old.source = better.source;
      old.needsUpdate = true;
    }
  });
}
