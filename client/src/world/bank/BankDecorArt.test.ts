import { describe, expect, it } from 'vitest';
import { Box3, Mesh, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';
import { BANK_1, BANK_5, placeFurniture, type BankLayout, type GameMap } from '@heist/shared';
import { buildBankDecor } from './BankDecorArt';
import { createBankMaterials } from './bankMaterials';
import { deskThings } from './furniture/deskThings';

const map = { banks: [{ tier: 1, x: 10, z: -8 }] } as unknown as GameMap;
const layouts = new Map<number, BankLayout>([[1, BANK_1]]);
const materials = createBankMaterials();
const decor = buildBankDecor(map, materials, layouts);
const triangles = (name: string, root: Object3D = decor) => {
  let n = 0;
  root.traverse((o) => {
    if (!(o instanceof Mesh) || (o.name || (o.material as Material).name) !== name) return;
    const g = o.geometry as BufferGeometry;
    n += (g.index?.count ?? g.getAttribute('position').count) / 3;
  });
  return n;
};

describe('buildBankDecor', () => {
  it('splits a bank into one group per storey, tagged for BankLod, with a handful of meshes each', () => {
    const bank = decor.children[0];
    expect(bank?.children.length).toBe(BANK_1.storeys);
    bank?.children.forEach((g, i) => {
      expect(g.userData).toMatchObject({ bankTier: 1, storey: i, fine: true });
      expect(g.children.length).toBeLessThanOrEqual(9);
    });
  });

  it('puts a screen and papers on every desk, and nowhere else', () => {
    const desks = placeFurniture(BANK_1, { x: 0, z: 0 }).filter((p) => p.desk).length;
    expect(desks).toBeGreaterThan(8);
    expect(triangles('bank-screen')).toBe(desks * 2);
    expect(triangles('bank-papers')).toBeGreaterThan(desks * 24);
  });

  it('puts soft shadows under furniture', () => {
    expect(triangles('soft-shadows')).toBeGreaterThan(20);
  });

  it('dresses a bigger bank too', () => {
    const big = buildBankDecor(
      { banks: [{ tier: 5, x: 0, z: 0 }] } as unknown as GameMap,
      materials,
      new Map([[5, BANK_5]]),
    );
    expect(triangles('bank-screen', big)).toBeGreaterThan(20);
  });
});

describe('deskThings', () => {
  it('keeps everything on the desk, with the screen toward the chair', () => {
    for (let i = 0; i < 12; i++) {
      const box = new Box3().setFromObject(deskThings(materials, 2.076, 0.668, `t${i}`));
      expect(Math.max(-box.min.x, box.max.x)).toBeLessThan(1.05);
      expect(Math.max(-box.min.z, box.max.z)).toBeLessThan(0.36);
      expect(box.min.y).toBeGreaterThan(-0.03);
    }
  });

  it('is the same desk every time', () => {
    const size = (seed: string) =>
      new Box3().setFromObject(deskThings(materials, 2, 0.7, seed)).getSize(new Vector3());
    expect(size('a')).toEqual(size('a'));
  });
});
