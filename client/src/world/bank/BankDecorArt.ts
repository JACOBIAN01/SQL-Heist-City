import {
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
} from 'three';
import {
  BANK_LAYOUTS,
  FURNITURE_PIECES,
  isFurniturePiece,
  placeFurniture,
  type BankLayout,
  type GameMap,
} from '@heist/shared';
import { mergeByMaterial } from '../../render/mergeByMaterial';
import type { BankMaterials } from './bankMaterials';
import { deskThings } from './furniture/deskThings';

/** Things that hang, lie flat or stand elsewhere than on the floor have no soft shadow. */
const NO_SHADE = /^(Door_|Carpet_|Light_)/;
/** How far the soft shadow reaches beyond the thing that throws it (m). */
const SHADE_REACH = 0.25;

function softShade(): MeshBasicMaterial {
  const canvas = typeof document === 'undefined' ? undefined : document.createElement('canvas');
  const g = canvas?.getContext('2d');
  let map: CanvasTexture | null = null;
  if (canvas && g) {
    canvas.width = canvas.height = 64;
    const round = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    round.addColorStop(0, 'rgba(0,0,0,1)');
    round.addColorStop(0.5, 'rgba(0,0,0,0.4)');
    round.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = round;
    g.fillRect(0, 0, 64, 64);
    map = new CanvasTexture(canvas);
  }
  return new MeshBasicMaterial({
    map,
    color: 0x000000,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
}

/** Flat squares on the floor, as one geometry. */
class Shades {
  private readonly position: number[] = [];

  add(x0: number, x1: number, y: number, z0: number, z1: number): void {
    this.position.push(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    const n = this.position.length / 18;
    g.setAttribute('position', new Float32BufferAttribute(this.position, 3));
    const once = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];
    g.setAttribute(
      'uv',
      new Float32BufferAttribute(Array.from({ length: n }, () => once).flat(), 2),
    );
    return g;
  }
}

/**
 * The finishing touches that stop a bank looking like a stage set (11.9b): what lies on the desks,
 * and soft shadows under furniture. All art, built from the layout: nothing collides, and
 * everything is merged into a handful of meshes per storey.
 * Pattern: Builder — Why: one pass over a layout turns its data into the
 * decoration, so a new bank is dressed by describing it, not by hand.
 */
export function buildBankDecor(
  map: GameMap,
  materials: BankMaterials,
  layouts: ReadonlyMap<number, BankLayout> = BANK_LAYOUTS,
): Group {
  const root = new Group();
  root.name = 'bank-decor';
  const shade = softShade();
  for (const site of map.banks ?? []) {
    const layout = layouts.get(site.tier);
    if (!layout) continue;
    const bank = new Group();
    bank.name = `bank-decor-${layout.id}`;
    const furniture = placeFurniture(layout, site);
    for (let storey = 0; storey < layout.storeys; storey++) {
      const desks = new Group();
      const shades = new Shades();
      const floor = storey * layout.storeyHeight;
      furniture.forEach((p, i) => {
        if (p.storey !== storey || !isFurniturePiece(p.piece)) return;
        if (p.desk) {
          const { min, max } = FURNITURE_PIECES[p.piece];
          const own = deskThings(
            materials,
            (max[0] - min[0]) * p.scale,
            (max[2] - min[2]) * p.scale,
            `${layout.id}:${i}`,
          );
          own.position.set(p.x, p.y + max[1] * p.scale, p.z);
          own.rotation.y = p.yaw;
          desks.add(own);
        }
        const b = p.bounds;
        if (NO_SHADE.test(p.piece) || b.maxY - b.minY < 0.3 || b.minY - floor > 0.1) return;
        shades.add(
          b.minX - SHADE_REACH,
          b.maxX + SHADE_REACH,
          floor + 0.015,
          b.minZ - SHADE_REACH,
          b.maxZ + SHADE_REACH,
        );
      });
      const group = mergeByMaterial(desks, `storey-${storey}`);
      for (const mesh of group.children) mesh.receiveShadow = true;
      group.userData = { bankTier: site.tier, storey, fine: true };
      const soft = new Mesh(shades.geometry(), shade);
      soft.name = 'soft-shadows';
      soft.renderOrder = 1;
      group.add(soft);
      bank.add(group);
    }
    root.add(bank);
  }
  return root;
}
