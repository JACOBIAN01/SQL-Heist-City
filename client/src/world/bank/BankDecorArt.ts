import type { BufferGeometry } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BANK_LAYOUTS,
  FURNITURE_PIECES,
  isFurniturePiece,
  placeFurniture,
  type BankLayout,
  type GameMap,
} from '@heist/shared';
import { obeyBlackout } from '../../render/blackout';
import { PICTURE, wallSpots } from './wallOpenings';

/**
 * The finishing touches that stop a bank looking like a stage set (11.9b):
 * desk tops with monitors and keyboards over the cabinets, framed pictures along
 * the outside walls and soft shadows under furniture. All art, built from the layout: nothing
 * collides, and everything is merged into a handful of meshes per bank.
 * Pattern: Builder — Why: one pass over a layout turns its data into the
 * decoration, so a new bank is dressed by describing it, not by hand.
 */

export interface BankDecor {
  readonly root: Group;
  /** 0 by day … 1 at night: the screens seem brighter. */
  setNight(night: number): void;
}

const DESK_TOP = 0.05;
/** Pictures in the atlas: a landscape, a seascape and an abstract, side by side. */
const PAINTINGS = 3;
const NO_BLOB = /^(Door_|Window_|Curtains_|Carpet_|Light_)/;

/** Geometry gathered per material, merged into one mesh at the end. */
class Batch {
  private readonly parts: BufferGeometry[] = [];
  /** `color` paints the part in vertex colours; `tile` picks one of the picture atlas's tiles. */
  add(geo: BufferGeometry, matrix: Matrix4, options: { color?: number; tile?: number } = {}): void {
    const g = geo.clone();
    g.applyMatrix4(matrix);
    if (options.color !== undefined) {
      const c = new Color(options.color);
      const n = g.getAttribute('position').count;
      g.setAttribute(
        'color',
        new BufferAttribute(
          Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3] ?? 0),
          3,
        ),
      );
    }
    if (options.tile !== undefined) {
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + (options.tile ?? 0)) / PAINTINGS);
    }
    this.parts.push(g);
  }
  mesh(material: Material, name: string): Mesh | undefined {
    if (this.parts.length === 0) return undefined;
    const geometry = mergeGeometries(this.parts);
    if (!geometry) return undefined;
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    return mesh;
  }
  get size(): number {
    return this.parts.length;
  }
}

const canvasOf = (w: number, h: number) => {
  if (typeof document === 'undefined') return undefined;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  return g ? { c, g } : undefined;
};

function textured(canvas: ReturnType<typeof canvasOf>): CanvasTexture | undefined {
  if (!canvas) return undefined;
  const t = new CanvasTexture(canvas.c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function radialTexture(rgb: string): CanvasTexture | undefined {
  const cv = canvasOf(64, 64);
  if (!cv) return undefined;
  const grad = cv.g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(0.5, `rgba(${rgb},0.4)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  cv.g.fillStyle = grad;
  cv.g.fillRect(0, 0, 64, 64);
  return textured(cv);
}

/** Three pictures painted in code, as drawing routines for a 112 × 76 tile. */
function paintings(): ((g: CanvasRenderingContext2D) => void)[] {
  const paint = (draw: (g: CanvasRenderingContext2D) => void) => draw;
  return [
    paint((g) => {
      g.fillStyle = '#9cc7e8';
      g.fillRect(0, 0, 112, 40);
      g.fillStyle = '#5f8f4e';
      g.fillRect(0, 40, 112, 36);
      g.fillStyle = '#7da86a';
      g.beginPath();
      g.ellipse(30, 44, 50, 14, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffe9a0';
      g.beginPath();
      g.arc(86, 16, 8, 0, Math.PI * 2);
      g.fill();
    }),
    paint((g) => {
      g.fillStyle = '#d9a35c';
      g.fillRect(0, 0, 112, 30);
      g.fillStyle = '#2f6f9f';
      g.fillRect(0, 30, 112, 46);
      g.strokeStyle = '#a9d3ee';
      g.lineWidth = 2;
      for (let y = 38; y < 76; y += 9) {
        g.beginPath();
        g.moveTo(0, y);
        g.quadraticCurveTo(28, y - 5, 56, y);
        g.quadraticCurveTo(84, y + 5, 112, y);
        g.stroke();
      }
    }),
    paint((g) => {
      g.fillStyle = '#efe6d2';
      g.fillRect(0, 0, 112, 76);
      for (const [c, x, y, w, h] of [
        ['#b23a30', 10, 12, 40, 30],
        ['#2d4a7a', 54, 8, 46, 22],
        ['#d3a437', 36, 44, 56, 22],
      ] as const) {
        g.fillStyle = c;
        g.fillRect(x, y, w, h);
      }
    }),
  ];
}

/** The three pictures on one canvas, so a storey's pictures are one mesh and one draw call. */
function pictureAtlas(): CanvasTexture | undefined {
  const cv = canvasOf(112 * PAINTINGS, 76);
  if (!cv) return undefined;
  paintings().forEach((draw, i) => {
    cv.g.save();
    cv.g.translate(i * 112, 0);
    draw(cv.g);
    cv.g.restore();
  });
  return textured(cv);
}

const place = (x: number, y: number, z: number, yaw = 0) =>
  new Matrix4().makeRotationY(yaw).setPosition(x, y, z);
const local = (parent: Matrix4, x: number, y: number, z: number, yaw = 0) =>
  new Matrix4().multiplyMatrices(parent, place(x, y, z, yaw));

export function buildBankDecor(
  map: GameMap,
  layouts: ReadonlyMap<number, BankLayout> = BANK_LAYOUTS,
): BankDecor {
  const root = new Group();
  root.name = 'bank-decor';

  // Everything plain-coloured shares one material and is painted in vertex colours.
  const solid = new MeshStandardNodeMaterial({
    vertexColors: true,
    roughness: 0.55,
  });
  const WOOD = 0x6b4a30;
  const DARK = 0x1b1d21;
  const GOLD = 0xb48a32;
  const screen = new MeshStandardNodeMaterial({
    color: 0x0e1a2b,
    emissive: 0x9ec8ff,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });
  obeyBlackout(screen);
  const atlas = pictureAtlas();
  const pictures = new MeshStandardNodeMaterial({
    color: atlas ? 0xffffff : 0x8a9a7a,
    map: atlas ?? null,
    emissive: atlas ? 0xffffff : 0x8a9a7a,
    emissiveMap: atlas ?? null,
    emissiveIntensity: 0.1,
    roughness: 0.7,
  });
  obeyBlackout(pictures);
  const blob = new MeshBasicMaterial({
    map: radialTexture('0,0,0') ?? null,
    color: 0x000000,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
  const quad = (w: number, h: number) => new PlaneGeometry(w, h);
  const flatQuad = (w: number, d: number) => new PlaneGeometry(w, d).rotateX(-Math.PI / 2);

  /** One set of batches per bank and storey: each becomes a handful of meshes BankLod can switch. */
  interface Sets {
    solid: Batch;
    screens: Batch;
    pictures: Batch;
    blobs: Batch;
  }
  const newSets = (): Sets => ({
    solid: new Batch(),
    screens: new Batch(),
    pictures: new Batch(),
    blobs: new Batch(),
  });
  const addMesh = (group: Group, batch: Batch, material: Material, name: string, order = 0) => {
    const mesh = batch.mesh(material, name);
    if (!mesh) return;
    mesh.renderOrder = order;
    group.add(mesh);
  };

  for (const site of map.banks ?? []) {
    const layout = layouts.get(site.tier);
    if (!layout) continue;
    const sets = new Map<number, Sets>();
    const S = (storey: number): Sets => {
      let set = sets.get(storey);
      if (!set) sets.set(storey, (set = newSets()));
      return set;
    };
    const h = layout.storeyHeight;
    const furniture = placeFurniture(layout, site);

    // Desk tops, monitors and keyboards over the cabinets that serve as desks.
    for (const p of furniture) {
      if (!p.desk || !isFurniturePiece(p.piece)) continue;
      const b = FURNITURE_PIECES[p.piece];
      const w = (b.max[0] - b.min[0]) * p.scale;
      const d = (b.max[2] - b.min[2]) * p.scale;
      const top = b.max[1] * p.scale;
      const parent = place(p.x, p.y, p.z, p.yaw);
      // The worker sits on the piece's back (−z) side.
      const set = S(p.storey);
      set.solid.add(box(w + 0.12, DESK_TOP, d + 0.3), local(parent, 0, top + DESK_TOP / 2, -0.15), {
        color: WOOD,
      });
      const surface = top + DESK_TOP;
      const mx = -w * 0.22;
      set.solid.add(box(0.08, 0.2, 0.08), local(parent, mx, surface + 0.1, -0.15), { color: DARK });
      set.solid.add(box(0.52, 0.34, 0.04), local(parent, mx, surface + 0.37, -0.15), {
        color: DARK,
      });
      set.screens.add(quad(0.46, 0.28), local(parent, mx, surface + 0.37, -0.172, Math.PI));
      set.solid.add(box(0.42, 0.02, 0.14), local(parent, mx, surface + 0.01, -0.45), {
        color: DARK,
      });
    }

    // Framed pictures between the windows of the outside walls.
    let count = 0;
    for (const { kind, storey, wall, along } of wallSpots(layout, site)) {
      if (kind !== 'picture') continue;
      const [nx, nz] = wall.n;
      const yaw = Math.atan2(nx, nz);
      const [x, z] = wall.alongX ? [along, wall.fixed] : [wall.fixed, along];
      const at = (off: number) => place(x + nx * off, storey * h + PICTURE.y, z + nz * off, yaw);
      const set = S(storey);
      set.solid.add(box(PICTURE.width, PICTURE.height, 0.04), at(0.02), { color: GOLD });
      set.pictures.add(quad(PICTURE.width - 0.12, PICTURE.height - 0.12), at(0.045), {
        tile: count++ % PAINTINGS,
      });
    }

    // Soft shadows under things that stand on the floor.
    for (const p of furniture) {
      const b = p.bounds;
      if (NO_BLOB.test(p.piece) || b.maxY - b.minY < 0.3 || b.minY - p.storey * h > 0.1) continue;
      S(p.storey).blobs.add(
        flatQuad(b.maxX - b.minX + 0.5, b.maxZ - b.minZ + 0.5),
        place((b.minX + b.maxX) / 2, p.storey * h + 0.015, (b.minZ + b.maxZ) / 2),
      );
    }
    const bank = new Group();
    bank.name = `bank-decor-${layout.id}`;
    for (const [storey, set] of sets) {
      const group = new Group();
      group.name = `storey-${storey}`;
      group.userData = { bankTier: site.tier, storey, fine: true };
      addMesh(group, set.solid, solid, 'decor-solid');
      addMesh(group, set.screens, screen, 'screens');
      addMesh(group, set.pictures, pictures, 'pictures');
      addMesh(group, set.blobs, blob, 'soft-shadows', 1);
      if (group.children.length) bank.add(group);
    }
    root.add(bank);
  }

  return {
    root,
    setNight(night) {
      screen.emissiveIntensity = 0.55 + 0.3 * night;
    },
  };
}
