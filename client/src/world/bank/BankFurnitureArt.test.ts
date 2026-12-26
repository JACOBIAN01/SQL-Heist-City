import { describe, expect, it } from 'vitest';
import {
  Box3,
  BoxGeometry,
  Group,
  type InstancedBufferGeometry,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Vector3,
} from 'three';
import {
  BANK_1,
  BANK_LAYOUTS,
  FURNITURE_PIECES,
  placeFurniture,
  type FurniturePieceId,
  type GameMap,
} from '@heist/shared';
import { createBankMaterials } from './bankMaterials';
import { buildBankFurnishings, buildBankFurniture, buildPiece } from './BankFurnitureArt';
import { furnishingsFrom, SCANNED, SCANS } from './furniture/furnishings';
import { BUILT } from './furniture/pieces';

const materials = createBankMaterials();
const map = { banks: [{ tier: 1, x: 10, z: -8 }] } as unknown as GameMap;
const placed = placeFurniture(BANK_1, { x: 10, z: -8 });

const scene = () => {
  const root = new Group();
  for (const name of SCANS) {
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    mesh.name = name;
    root.add(mesh);
  }
  return root;
};

describe('the furniture of a bank', () => {
  it('has something to show for every piece a layout places', () => {
    for (const layout of BANK_LAYOUTS.values())
      for (const { piece } of layout.furniture ?? []) {
        const id = piece as FurniturePieceId;
        expect(Boolean(BUILT[id]) !== Boolean(SCANNED[id]), piece).toBe(true);
      }
  });

  // Doors in their frames and lamps' shades may be a little wider than what blocks you.
  it.each(Object.keys(BUILT) as FurniturePieceId[])('builds %s as large as it blocks', (id) => {
    const { min, max } = FURNITURE_PIECES[id];
    const box = new Box3().setFromObject(buildPiece(id, materials));
    const slack = id === 'Light_Desk' ? 0.1 : 0.05;
    for (const [i, axis] of (['x', 'y', 'z'] as const).entries()) {
      expect(box.min[axis], `${axis} from`).toBeGreaterThan((min[i] as number) - slack);
      expect(box.max[axis], `${axis} to`).toBeLessThan((max[i] as number) + slack);
    }
    const high = box.getSize(new Vector3()).y;
    if (high > 0.2) expect(high).toBeCloseTo(max[1] - min[1], 1);
  });

  it('is one group per storey, tagged for BankLod, with one mesh per material', () => {
    const bank = buildBankFurniture(materials, map).children[0];
    expect(bank?.children).toHaveLength(BANK_1.storeys);
    bank?.children.forEach((group, storey) => {
      expect(group.userData).toMatchObject({ bankTier: 1, storey });
      const used = group.children.map((m) => (m as Mesh).material);
      expect(new Set(used).size).toBe(used.length);
    });
  });
});

describe('the scanned furnishings', () => {
  const root = buildBankFurnishings(furnishingsFrom(scene()), map);
  const count = (scan: string) => {
    let n = 0;
    root.traverse((o: Object3D) => {
      if (o instanceof Mesh && o.name === scan)
        n += (o.geometry as InstancedBufferGeometry).instanceCount;
    });
    return n;
  };

  it('stands a sofa wherever the layout has one, where it blocks you', () => {
    const sofas = placed.filter((p) => p.piece === 'Couch_Medium1');
    expect(count('sofa')).toBe(sofas.length);
    const { geometry } = root.getObjectByName('sofa') as Mesh;
    // The last number of a row of its matrix is where it stands.
    expect(geometry.getAttribute('placeX').getW(0)).toBeCloseTo(sofas[0]?.x ?? NaN);
    expect(geometry.getAttribute('placeZ').getW(0)).toBeCloseTo(sofas[0]?.z ?? NaN);
  });

  it('hangs pictures on the walls and two cameras on every storey', () => {
    expect(count('paintingWide') + count('paintingTall')).toBeGreaterThan(3);
    expect(count('camera')).toBe(BANK_1.storeys * 2);
  });

  it('says which scan is missing', () => {
    const less = scene();
    less.remove(less.getObjectByName('clock') as Object3D);
    expect(() => furnishingsFrom(less)).toThrow('clock');
  });
});
