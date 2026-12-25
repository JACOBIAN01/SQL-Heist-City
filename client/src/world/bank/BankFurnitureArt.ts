import { Group, type Object3D } from 'three';
import {
  BANK_LAYOUTS,
  FURNITURE_PIECES,
  isFurniturePiece,
  placeFurniture,
  type FurniturePieceId,
  type GameMap,
  type PlacedFurniture,
} from '@heist/shared';
import { mergeByMaterial } from '../../render/mergeByMaterial';
import type { BankMaterials } from './bankMaterials';
import { DOOR_LEAF, doorLeaves } from './BankDoorLeaves';
import { SCANNED, ScanSet, type Furnishings } from './furniture/furnishings';
import { BUILT } from './furniture/pieces';
import { wallThings } from './furniture/wallThings';

/** A built piece as large as the layouts say it is. */
export function buildPiece(id: FurniturePieceId, materials: BankMaterials, seed = ''): Object3D {
  const build = BUILT[id];
  if (!build) throw new Error(`${id} is not built`);
  const { min, max } = FURNITURE_PIECES[id];
  const [w, h, d] = [0, 1, 2].map((i) => (max[i] as number) - (min[i] as number)) as [
    number,
    number,
    number,
  ];
  return build(materials, { w, h, d, seed });
}

const stand = (o: Object3D, p: PlacedFurniture): Object3D => {
  o.position.set(p.x, p.y, p.z);
  o.rotation.y = p.yaw;
  o.scale.setScalar(p.scale);
  return o;
};

/** Every storey of every bank, in a group of its own that `BankLod` can switch. */
function eachStorey(
  map: GameMap,
  name: string,
  fill: (
    storey: number,
    placed: readonly PlacedFurniture[],
    bank: { layout: BankLayoutOf; site: Site },
  ) => Object3D,
  /** Small things: drawn only on the storey the player is on. */
  fine = false,
): Group {
  const root = new Group();
  root.name = name;
  for (const site of map.banks ?? []) {
    const layout = BANK_LAYOUTS.get(site.tier);
    if (!layout) continue;
    const bank = new Group();
    bank.name = `${name}-${layout.id}`;
    const placed = placeFurniture(layout, site);
    for (let storey = 0; storey < layout.storeys; storey++) {
      const group = fill(
        storey,
        placed.filter((p) => p.storey === storey),
        { layout, site },
      );
      if (!group.children.length) continue;
      group.userData = { bankTier: site.tier, storey, fine };
      bank.add(group);
    }
    root.add(bank);
  }
  return root;
}
type Site = NonNullable<GameMap['banks']>[number];
type BankLayoutOf = NonNullable<ReturnType<typeof BANK_LAYOUTS.get>>;

/**
 * Draws the furniture that is built from the banks' own materials, from the same placement list
 * the colliders come from (placeFurniture), so a solid desk is exactly where it blocks you. Each
 * storey's pieces and door leaves are merged into one mesh per material.
 */
export function buildBankFurniture(materials: BankMaterials, map: GameMap): Group {
  return eachStorey(map, 'bank-furniture', (storey, placed, { layout, site }) => {
    const parts = new Group();
    placed.forEach((p, i) => {
      if (isFurniturePiece(p.piece) && BUILT[p.piece])
        parts.add(stand(buildPiece(p.piece, materials, `${layout.id}:${storey}:${i}`), p));
    });
    for (const l of doorLeaves(layout, site)) {
      if (l.storey !== storey) continue;
      const leaf = buildPiece(DOOR_LEAF, materials);
      leaf.position.set(l.x, l.y, l.z);
      leaf.rotation.y = l.yaw;
      leaf.scale.set(l.sx, l.sy, l.sx);
      parts.add(leaf);
    }
    const merged = mergeByMaterial(parts, `storey-${storey}`);
    for (const mesh of merged.children) mesh.receiveShadow = true;
    return merged;
  });
}

/** A cup of pens on one desk, an open notebook on the next: where no paper lies (deskThings.ts). */
function penAndNotebook(set: ScanSet, p: PlacedFurniture, i: number): void {
  if (!isFurniturePiece(p.piece)) return;
  const { min, max } = FURNITURE_PIECES[p.piece];
  const wide = (max[0] - min[0]) * p.scale;
  const [scan, x, z] = i % 2 ? (['binder', 0.36, 0.06] as const) : (['pens', 0.4, 0.2] as const);
  const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)];
  const [dx, dz] = [x * wide, z];
  set.add(
    scan,
    p.x + dx * c + dz * s,
    p.y + max[1] * p.scale,
    p.z - dx * s + dz * c,
    p.yaw + Math.PI,
  );
}

/** The furniture that was scanned, and all that hangs on the walls, once it has arrived. */
export function buildBankFurnishings(furnishings: Furnishings, map: GameMap): Group {
  const furniture = eachStorey(map, 'bank-furnishings', (_storey, placed) => {
    const set = new ScanSet();
    for (const p of placed) {
      const as = isFurniturePiece(p.piece) ? SCANNED[p.piece] : undefined;
      if (!as) continue;
      // No two plants are turned the same way.
      const own = as.scan.startsWith('plant') ? p.x * 7.3 + p.z * 3.1 : 0;
      set.add(as.scan, p.x, p.y, p.z, p.yaw + own, p.scale * as.size);
    }
    return set.build(furnishings);
  });
  const walls = eachStorey(
    map,
    'bank-walls',
    (storey, placed, { layout, site }) => {
      const set = wallThings(layout, site, storey);
      placed.filter((p) => p.desk).forEach((p, i) => penAndNotebook(set, p, i));
      return set.build(furnishings);
    },
    true,
  );
  return new Group().add(furniture, walls);
}
