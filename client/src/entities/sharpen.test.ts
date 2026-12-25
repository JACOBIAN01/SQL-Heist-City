import { describe, expect, it, vi } from 'vitest';
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Group,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Texture,
} from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { sharpen } from './sharpen';

/** Somebody whose head has this many triangles and whose picture has this many pixels a side. */
function person(triangles: number, side: number) {
  const n = triangles * 3;
  const geometry = new BufferGeometry();
  for (const [name, size] of [
    ['position', 3],
    ['uv', 2],
    ['skinIndex', 4],
    ['skinWeight', 4],
  ] as const)
    geometry.setAttribute(name, new BufferAttribute(new Float32Array(n * size).fill(0.5), size));
  geometry.setIndex([...Array(n).keys()]);
  const map = new Texture({ width: side, height: side } as HTMLImageElement);
  const mesh = new SkinnedMesh(
    geometry,
    new MeshStandardMaterial({ name: 'rocketbox_head', map, roughnessMap: map }),
  );
  mesh.name = 'head';
  const bone = new Bone();
  mesh.bind(new Skeleton([bone]));
  return new Group().add(bone, mesh);
}
const headOf = (body: Group) => {
  const mesh = body.getObjectByName('head') as SkinnedMesh;
  return { mesh, geometry: mesh.geometry, material: mesh.material as MeshStandardMaterial };
};

describe('sharpen', () => {
  it('gives everybody who wears the body the finer skin and pictures, and keeps who they are', () => {
    const body = person(2, 64);
    const somebody = clone(body) as Group;
    const { mesh, geometry, material } = headOf(somebody);
    const forgotten = vi.fn();
    const { map } = material;
    map?.addEventListener('dispose', forgotten);
    sharpen(body, person(5, 256));

    expect(headOf(somebody).mesh).toBe(mesh);
    expect(geometry.index?.count).toBe(15);
    expect(geometry.getAttribute('position').count).toBe(15);
    expect(material.map).toBe(map);
    expect(map?.image).toMatchObject({ width: 256 });
    // Two uses of one picture change it once.
    expect(forgotten).toHaveBeenCalledOnce();
  });

  it('works out anew which vertex is cloth, for whoever wears a colour', () => {
    const body = person(2, 64);
    headOf(body).geometry.setAttribute('region', new BufferAttribute(new Float32Array(6), 1));
    sharpen(body, person(5, 256));
    expect(headOf(body).geometry.getAttribute('region').count).toBe(15);
  });

  it('leaves alone what has no finer copy', () => {
    const body = person(2, 64);
    sharpen(body, new Group());
    expect(headOf(body).geometry.index?.count).toBe(6);
  });
});
