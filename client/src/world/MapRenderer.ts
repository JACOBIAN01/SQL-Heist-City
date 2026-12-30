import {
  type BufferGeometry,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AnchorKind, GameMap, MapBox, MapBoxKind } from '@heist/shared';

const ANCHOR_COLOR: Readonly<Record<AnchorKind, number>> = {
  elevator: 0x33d6c4,
  vault_console: 0xf2b134,
  safehouse: 0x6bd36b,
  shop: 0xe8a33d,
  job_board: 0x9b7bff,
  intel_terminal: 0x4fc3f7,
};

const DOOR_COLOR = 0x9aa3ad;

const KIND_COLOR: Readonly<Record<MapBoxKind, number>> = {
  wall: 0x3a3f47,
  building: 0x5d6571,
  interior: 0x8b8f96,
  crate: 0x8a6a3b,
  step: 0x6d737c,
  cover: 0x4b5058,
  shell: 0x5d6571,
  kerb: 0x9a9da3,
  furniture: 0x7a5c3e,
  ramp: 0xc98a3a,
};

/** Tiled asphalt-with-grid texture: gives the eye something to judge speed by. */
function groundTexture(tiles: number): CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.fillStyle = '#4a4f57';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#5a6069';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, size, size);
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(tiles, tiles);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/**
 * Builds renderable geometry from the shared map: one InstancedMesh per box
 * kind (a handful of draw calls however many boxes) plus a ground plane.
 */
/** `skip`: boxes something else draws (dressed banks); they still collide, they are just not boxes on screen. */
export function buildMapObject(map: GameMap, skip: (b: MapBox) => boolean = () => false): Object3D {
  const root = new Group();
  // Beyond the city's streets the land is drawn by itself (see Outskirts).
  const side = (map.city && map.ground ? map.city.halfSize : map.halfSize) * 2;

  const ground = new Mesh(
    new PlaneGeometry(side, side),
    new MeshStandardMaterial({ map: groundTexture(side / 4), roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'map-ground';
  root.add(ground);

  const byKind = new Map<MapBoxKind, GameMap['boxes'][number][]>();
  // The edge of the world is a fence and a shore, not a wall; a ramp is drawn as its surface.
  const unseen = (b: MapBox) =>
    map.ground !== undefined && (b.kind === 'wall' || b.kind === 'ramp');
  for (const b of map.boxes)
    if (!skip(b) && !unseen(b)) byKind.set(b.kind, [...(byKind.get(b.kind) ?? []), b]);

  const unit = new BoxGeometry(1, 1, 1);
  const matrix = new Matrix4();
  for (const [kind, boxes] of byKind) {
    const mesh = new InstancedMesh(
      unit,
      new MeshStandardMaterial({ color: new Color(KIND_COLOR[kind]), roughness: 0.85 }),
      boxes.length,
    );
    boxes.forEach((b, i) => {
      matrix.makeScale(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ);
      matrix.setPosition((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
      mesh.setMatrixAt(i, matrix);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `map-${kind}`;
    root.add(mesh);
  }

  // Vault doors are separate meshes so they can disappear when the vault opens.
  for (const d of map.doors ?? []) {
    if (skip(d.box)) continue; // a dressed bank draws its own vault door
    const b = d.box;
    const door = new Mesh(
      new BoxGeometry(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ),
      new MeshStandardMaterial({ color: DOOR_COLOR, metalness: 0.6, roughness: 0.4 }),
    );
    door.position.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
    door.castShadow = true;
    door.name = `door-${d.id}`;
    root.add(door);
  }

  // A glowing pad on the floor wherever F does something.
  const pads = new Map<AnchorKind, BufferGeometry[]>();
  for (const { kind, radius, x, y, z } of map.anchors ?? []) {
    const pad = new CylinderGeometry(radius * 0.6, radius * 0.6, 0.06, 24);
    pads.set(kind, [...(pads.get(kind) ?? []), pad.translate(x, y + 0.03, z)]);
  }
  // One mesh a kind: there are over forty pads, and they never move.
  for (const [kind, all] of pads) {
    const color = ANCHOR_COLOR[kind];
    const mesh = new Mesh(
      mergeGeometries(all),
      new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6 }),
    );
    mesh.name = `anchors-${kind}`;
    root.add(mesh);
  }
  return root;
}

/** What the city kit draws instead of boxes: building shells, kerbs, the plain ground and the city wall (behind the outskirts). */
const KIT_COVERED = new Set(['map-ground', 'map-shell', 'map-kerb', 'map-wall']);

/** Hides the stand-in boxes once the city's kit art is in the scene. Bank walls, cover and doors stay. */
export function hideKitCovered(root: Object3D): void {
  for (const child of root.children) if (KIT_COVERED.has(child.name)) child.visible = false;
}

/** Hides the stand-in boxes of solid furniture once the interior kit draws the real pieces. */
export function hideFurnitureBoxes(root: Object3D): void {
  for (const child of root.children) if (child.name === 'map-furniture') child.visible = false;
}

/** Shows the door of every vault still closed and hides the rest. */
export function setClosedDoors(root: Object3D, closedDoorIds: ReadonlySet<string>): void {
  for (const child of root.children) {
    if (child.name.startsWith('door-')) child.visible = closedDoorIds.has(child.name.slice(5));
  }
}
