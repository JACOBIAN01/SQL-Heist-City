import { BoxGeometry, Matrix4, MeshStandardMaterial, Vector3, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { createBankMaterials } from '../world/bank/bankMaterials';
import { stillInstances } from './stillInstances';

describe('stillInstances', () => {
  const box = new BoxGeometry(1, 1, 1);
  const wood = new MeshStandardMaterial();
  const at = (x: number, turn = 0) =>
    new Matrix4().makeRotationY(turn).setPosition(new Vector3(x, 1, -x));

  it('keeps the first three rows of each matrix, which put a corner where the matrix does', () => {
    const places = [at(3, 0.4), at(-20, 2)];
    const { geometry } = stillInstances(box, wood, places);
    expect(geometry.instanceCount).toBe(2);
    const corner = new Vector3(0.5, -0.5, 0.5);
    places.forEach((place, i) => {
      const [x, y, z] = ['placeX', 'placeY', 'placeZ'].map((name) => {
        const row = geometry.getAttribute(name);
        const { x: a, y: b, z: c } = corner;
        return row.getX(i) * a + row.getY(i) * b + row.getZ(i) * c + row.getW(i);
      }) as [number, number, number];
      expect(new Vector3(x, y, z).distanceTo(corner.clone().applyMatrix4(place))).toBeLessThan(
        1e-5,
      );
    });
  });

  it('reaches as far as the farthest of them, or it would vanish while in view', () => {
    const { boundingSphere } = stillInstances(box, wood, [at(-20), at(20)]).geometry;
    for (const x of [-20, 20])
      expect(boundingSphere?.containsPoint(new Vector3(x, 1, -x))).toBe(true);
  });

  it('gives each its own shade, and leaves the material of unshaded ones alone', () => {
    const shaded = stillInstances(box, wood, [at(1), at(2)], [0.5, 0.75]);
    const colour = shaded.geometry.getAttribute('color');
    expect([colour.getX(0), colour.getY(1), colour.getZ(1)]).toEqual([0.5, 0.75, 0.75]);
    expect(shaded.material.vertexColors).toBe(true);
    expect(stillInstances(box, wood, [at(1)]).material.vertexColors).toBe(false);
    expect(stillInstances(box, wood, [at(3)], [1]).material).toBe(shaded.material);
  });

  it('shares one material, and so one shader, between all meshes of the same stuff', () => {
    const [chairs, tables] = [
      stillInstances(box, wood, [at(1)]),
      stillInstances(box, wood, [at(2)]),
    ];
    expect(tables.material).toBe(chairs.material);
    const other = stillInstances(box, new MeshStandardMaterial(), [at(1)]).material;
    expect(other.shapePositionNode).toBe(chairs.material.shapePositionNode);
  });

  it("keeps the numbers of a bank's surface as vectors, which its shader reads them as", () => {
    const { doorSteel } = createBankMaterials();
    const { userData } = stillInstances(box, doorSteel, [at(1)]).material;
    expect(Object.keys(userData)).toEqual(Object.keys(doorSteel.userData));
    expect(Object.values(userData).length).toBeGreaterThan(0);
    for (const v of Object.values(userData)) expect(v).toBeInstanceOf(Vector4);
  });
});
