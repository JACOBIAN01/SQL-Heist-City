import { describe, expect, it } from 'vitest';
import { Box3, InstancedBufferGeometry, Matrix4, Vector3, type Mesh } from 'three';
import {
  FITTING_HEIGHT,
  HEIST_MAP,
  box,
  wallRunRect,
  type MapBox,
  type WallRun,
} from '@heist/shared';
import { createBankMaterials } from './bankMaterials';
import { VaultArt } from './VaultArt';
import { buildVaultDoor, poseVaultDoor } from './VaultDoor';
import { cashShelves, depositWalls } from './vaultFittings';
import { VAULT_TIMING } from './vaultAnimation';

const materials = createBankMaterials();

/** One mesh drawn in many places (stillInstances). */
const isMany = (o: object): o is Mesh<InstancedBufferGeometry> =>
  (o as Mesh).geometry instanceof InstancedBufferGeometry;

/** The box round all the places a mesh is drawn in. */
function reach({ geometry }: Mesh): Box3 {
  geometry.computeBoundingBox();
  const all = new Box3();
  const rows = ['placeX', 'placeY', 'placeZ'].map((name) => geometry.getAttribute(name));
  for (let i = 0; i < (geometry as InstancedBufferGeometry).instanceCount; i++) {
    const at = rows.flatMap((r) => [r?.getX(i), r?.getY(i), r?.getZ(i), r?.getW(i)] as number[]);
    const place = new Matrix4().fromArray([...at, 0, 0, 0, 1]).transpose();
    all.union((geometry.boundingBox as Box3).clone().applyMatrix4(place));
  }
  return all;
}

describe('buildVaultDoor', () => {
  // A door in a wall along z (thin in x) with the console to its west.
  const door: MapBox = { ...box('interior', 4, -5.3, 0.3, 2.4, 2.4), minY: 6, maxY: 8.4 };
  const rig = buildVaultDoor(door, { x: 2.4, z: -5.3 }, materials);

  it('stands in the doorway, its face toward the console', () => {
    expect(rig.root.position.toArray()).toEqual([4, 6, -5.3]);
    // The door's own +z (its face) points west, to the console.
    const face = new Vector3(0, 0, 1).applyEuler(rig.root.rotation);
    expect(face.x).toBeCloseTo(-1);
    expect(rig.radius).toBeCloseTo(1.16);
  });

  it('swings into the vault, away from the console', () => {
    const centre = () => {
      rig.root.updateMatrixWorld(true);
      return new Box3().setFromObject(rig.pivot).getCenter(new Vector3());
    };
    poseVaultDoor(rig, { wheel: 0, bolts: Array(12).fill(0), swing: 0 });
    const shut = centre();
    poseVaultDoor(rig, { wheel: 0, bolts: Array(12).fill(1), swing: 1 });
    const open = centre();
    expect(open.x).toBeGreaterThan(shut.x + 0.5); // east: into the vault
  });

  it('fits its hole: shut, only the bolts reach past the ring', () => {
    poseVaultDoor(rig, { wheel: 0, bolts: Array(12).fill(1), swing: 0 });
    for (const b of rig.bolts) expect(b.at.length() + 0.16).toBeLessThan(rig.radius);
    poseVaultDoor(rig, { wheel: 0, bolts: Array(12).fill(0), swing: 0 });
    for (const b of rig.bolts) expect(b.at.length() + 0.16).toBeGreaterThan(rig.radius + 0.05);
  });

  it('draws the bolts back toward the middle', () => {
    poseVaultDoor(rig, { wheel: 0, bolts: Array(12).fill(0), swing: 0 });
    const out = rig.bolts[0]?.at.x ?? 0;
    poseVaultDoor(rig, { wheel: 0, bolts: Array(12).fill(1), swing: 0 });
    expect(rig.bolts[0]?.at.x ?? 0).toBeLessThan(out);
  });
});

describe('VaultArt', () => {
  it('draws the vault goods as the bank surfaces they are made of, by one shader each', () => {
    const at = { x: 10, z: 20 };
    const run: WallRun = { x: 2, z: -3, width: 4, facing: '-x' };
    const [here, there] = [6, 12].map((floor) => depositWalls([run], at, floor, materials));
    const lock = (g: typeof here) =>
      g?.children.find((c) => c.name === 'box-locks') as Mesh<
        InstancedBufferGeometry,
        typeof materials.brass
      >;
    expect(lock(here).material.colorNode).toBe(materials.brass.colorNode);
    expect(lock(here).material.normalNode).toBe(materials.brass.normalNode);
    expect(lock(there).material).toBe(lock(here).material);
  });

  it('stocks the vault: deposit boxes with two locks each, bundled notes and gold', () => {
    const art = new VaultArt(HEIST_MAP, materials);
    art.onVaults([{ id: HEIST_MAP.vaults?.[0]?.id ?? '', tier: 1, locks: 3, opened: 0 }], 0);
    const count = (name: string) => {
      let n = 0;
      art.root.traverse((o) => {
        if (o.name.startsWith(name))
          n += ((o as Mesh).geometry as InstancedBufferGeometry).instanceCount;
      });
      return n;
    };
    expect(count('box-doors')).toBeGreaterThan(100);
    expect(count('box-locks')).toBe(count('box-doors'));
    expect(count('cash-bricks')).toBeGreaterThan(50);
    expect(count('gold')).toBeGreaterThan(10);
  });

  it('keeps every box, note and bar inside the space its collider takes', () => {
    const run: WallRun = { x: 2, z: -3, width: 4, facing: '-x' };
    const r = wallRunRect(run, { x: 10, z: 20 });
    for (const g of [
      depositWalls([run], { x: 10, z: 20 }, 6, materials),
      cashShelves([run], { x: 10, z: 20 }, 6, materials),
    ])
      for (const mesh of g.children as Mesh[]) {
        // A box left open sticks out into the room.
        if (mesh.name.startsWith('box-')) continue;
        const b = reach(mesh);
        expect(b.min.x).toBeGreaterThan(r.minX - 0.02);
        expect(b.max.x).toBeLessThan(r.maxX + 0.02);
        expect(b.min.z).toBeGreaterThan(r.minZ - 0.02);
        expect(b.max.z).toBeLessThan(r.maxZ + 0.02);
        expect(b.min.y).toBeGreaterThan(5.99);
        expect(b.max.y).toBeLessThan(6 + FITTING_HEIGHT + 0.02);
      }
  });

  it('seats the door in a deep steel jamb: a sleeve through the wall, a step and rivets', () => {
    const door = new VaultArt(HEIST_MAP, materials).root.getObjectByName('vault-door');
    if (!door) throw new Error('no door');
    door.updateMatrixWorld(true);
    const frame = door.children.filter((c) => (c as Mesh).isMesh && !isMany(c));
    // The sleeve runs 0.5 m through the wall: the merged frame reaches a quarter metre either side.
    const depth = new Box3();
    for (const c of frame) depth.union(new Box3().setFromObject(c));
    expect(depth.max.z - depth.min.z).toBeGreaterThan(0.45);
    // 24 bolt heads round the ring, and the rivets round the plate.
    const many = door.children.filter(isMany).map((c) => c.geometry.instanceCount);
    expect(many).toHaveLength(2);
    expect(many[0]).toBe(24);
    expect(many[1]).toBeGreaterThan(20);
  });

  it('opens the door over time once the last lock falls, turning on its hinge', () => {
    const art = new VaultArt(HEIST_MAP, materials);
    const id = HEIST_MAP.vaults?.[0]?.id ?? '';
    art.onVaults([{ id, tier: 1, locks: 3, opened: 2 }], 0);
    art.onVaults([{ id, tier: 1, locks: 3, opened: 3 }], 1);
    const door = art.root.getObjectByName('vault-door');
    const pivot = door?.getObjectByName('vault-leaf');
    art.update(1.1, 0.1);
    expect(pivot?.rotation.y ?? 0).toBeCloseTo(0);
    art.update(1 + VAULT_TIMING.swingDelay + VAULT_TIMING.swing + 0.5, 0.1);
    expect(pivot?.rotation.y ?? 0).toBeCloseTo(VAULT_TIMING.swingAngle);
  });
});
