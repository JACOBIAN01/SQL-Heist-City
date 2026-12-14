import { describe, expect, it } from 'vitest';
import {
  Bone,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Layers,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
  type Object3D,
} from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { DRESSED } from './clothRegions';
import { DressedLook } from './DressedLook';

/** A person of three triangles (top, head, strands): nose tip at (0, 1.7, 0.14), head bone at 1.6 m. */
function template(): Group {
  const bones = ['spine_03', 'Head'].map((name) => Object.assign(new Bone(), { name }));
  (bones[1] as Bone).position.y = 1.6;
  const root = new Group().add(...bones);
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton(bones);
  const part = (kind: string, bone: number, points: number[]) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    geometry.setAttribute(
      'skinIndex',
      new Uint16BufferAttribute(
        [0, 1, 2].flatMap(() => [bone, 0, 0, 0]),
        4,
      ),
    );
    geometry.setAttribute(
      'skinWeight',
      new Float32BufferAttribute(
        [0, 1, 2].flatMap(() => [1, 0, 0, 0]),
        4,
      ),
    );
    geometry.setIndex([0, 1, 2]);
    const material = new MeshStandardMaterial({ name: `rocketbox_${kind}` });
    const mesh = new SkinnedMesh(geometry, material);
    mesh.name = kind;
    mesh.bind(skeleton);
    root.add(mesh);
  };
  part('body', 0, [0, 1, 0, 0.1, 1.2, 0, 0, 1.4, 0.1]);
  part('head', 1, [0.08, 1.7, 0.2, 0, 1.7, 0.14, 0, 1.8, 0.1]); // an ear-ring further out is no nose
  part('opacity', 1, [0, 1.8, 0, 0.1, 1.8, 0, 0, 1.9, 0]);
  return root;
}
const shared = template();
const dress = () => {
  const model = clone(shared);
  const look = DressedLook.of(model);
  if (!look) throw new Error('not dressed');
  const mesh = (name: string) => model.getObjectByName(name) as SkinnedMesh;
  const materialOf = (name: string) => mesh(name).material as MeshStandardMaterial;
  return { model, look, mesh, materialOf };
};
const original = (name: string) => (shared.getObjectByName(name) as SkinnedMesh).material;

describe('earned looks on a person in real clothes', () => {
  it('are not for painted bodies', () => {
    expect(DressedLook.of(new Group())).toBeUndefined();
  });

  it('dye the top of the wearer alone, and come off again', () => {
    const [a, b] = [dress(), dress()];
    expect(a.materialOf('body')).toBe(original('body')); // nobody pays for what they do not wear
    a.look.wear({ outfit: 0xc0392b });
    expect(a.materialOf('body')).not.toBe(original('body'));
    expect(a.materialOf('head')).toBe(original('head'));
    expect(b.materialOf('body')).toBe(original('body'));
    const region = a.mesh('body').geometry.getAttribute('region');
    expect([...region.array]).toEqual([DRESSED.top, DRESSED.top, DRESSED.top]);
    // Everybody's dye is one compiled program.
    b.look.wear({ outfit: 0x16a085 });
    expect(a.materialOf('body').customProgramCacheKey()).toBe(
      b.materialOf('body').customProgramCacheKey(),
    );
    a.look.wear({});
    expect(a.materialOf('body')).toBe(original('body'));
  });

  it('draw bandana, balaclava and party mask on the face itself', () => {
    const { look, materialOf } = dress();
    for (const shape of ['bandana', 'balaclava', 'clown'] as const) {
      look.wear({ mask: { shape, color: 0x222222 } });
      expect(materialOf('head'), shape).not.toBe(original('head'));
      expect(materialOf('body'), shape).toBe(original('body'));
    }
    look.wear({});
    expect(materialOf('head')).toBe(original('head'));
  });

  it('press loose hair under a balaclava, and let it out again', () => {
    const { look, mesh } = dress();
    const camera = new Layers();
    look.wear({ mask: { shape: 'balaclava', color: 0 } });
    expect(mesh('opacity').layers.test(camera)).toBe(false);
    look.wear({ mask: { shape: 'bandana', color: 0 } });
    expect(mesh('opacity').layers.test(camera)).toBe(true);
  });

  it('hang a visor and a red nose where the face is', () => {
    const { look, model } = dress();
    const head = model.getObjectByName('Head') as Object3D;
    look.wear({ mask: { shape: 'clown', color: 0xf1c40f } });
    model.updateMatrixWorld(true);
    expect(head.children).toHaveLength(1);
    const nose = head.children[0]?.getWorldPosition(new Vector3());
    expect(nose?.distanceTo(new Vector3(0, 1.7, 0.14))).toBeLessThan(1e-6);
    look.wear({ mask: { shape: 'visor', color: 0x2980b9 } });
    expect(head.children).toHaveLength(1);
    look.wear({});
    expect(head.children).toHaveLength(0);
  });
});
