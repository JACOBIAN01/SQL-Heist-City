import { describe, expect, it } from 'vitest';
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Texture,
  Vector3,
} from 'three';
import { CityKit, piecesFromScene } from './CityKit';
import { testSkins } from './building/testSkins';
import {
  buildBlockGeometry,
  buildPieces,
  buildShadowGeometry,
  SHADOW_INSET,
} from './chunkGeometry';
import { parseKitManifest } from './kitManifest';
import { createKitMaterials, layersTexture } from './kitMaterials';
import type { ChunkPlan } from './plan';

const materials = () =>
  createKitMaterials(layersTexture(new Uint8Array(16 * 4), 2, 4), new Texture());

/** A kit with one 1-triangle piece facing +z (a window, sampling interior1) and one decal. */
function tinyKit(): CityKit {
  const scene = new Group();
  const piece = new Group();
  piece.name = 'P';
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2));
  g.setAttribute('_layer', new BufferAttribute(new Float32Array([1, 1, 0]), 1));
  piece.add(new Mesh(g, new MeshStandardMaterial({ name: 'kit' })));
  const d = new BufferGeometry();
  d.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  d.setAttribute('normal', new BufferAttribute(new Float32Array(9), 3));
  piece.add(new Mesh(d, new MeshStandardMaterial({ name: 'decal' })));
  scene.add(piece);
  const manifest = parseKitManifest({
    version: 1,
    layerSize: 2,
    layers: ['asphalt', 'interior1', 'interior2', 'concrete'],
    interiorLayers: ['interior1', 'interior2'],
    files: { geometry: 'g', layers: 'l', decals: 'd' },
    pieces: { P: { tris: 1, min: [0, 0, 0], size: [1, 1, 0], decal: true, layers: ['interior1'] } },
  });
  return new CityKit(manifest, piecesFromScene(scene), materials());
}

const plan = (over: Partial<ChunkPlan>): ChunkPlan => ({
  id: 'c',
  bounds: { minX: 0, maxX: 10, minZ: 0, maxZ: 10 },
  placements: [],
  ground: [],
  walls: [],
  houses: [],
  casters: [],
  ...over,
});

const vec = (g: BufferGeometry, name: string, i: number) =>
  new Vector3().fromBufferAttribute(g.getAttribute(name) as BufferAttribute, i);

/** The direction a triangle faces from its winding (counter-clockwise = front). */
function faceNormal(g: BufferGeometry, t: number): Vector3 {
  const idx = g.getIndex();
  const [a, b, c] = [0, 1, 2].map((k) => vec(g, 'position', idx?.getX(t * 3 + k) ?? 0)) as [
    Vector3,
    Vector3,
    Vector3,
  ];
  return b.sub(a).cross(c.sub(a)).normalize();
}

describe('buildPieces', () => {
  const kit = tinyKit();

  it('moves and turns pieces into place, normals with them', () => {
    const g = buildPieces(kit, plan({ placements: [{ piece: 'P', x: 5, y: 3, z: 2, turn: 1 }] }));
    if (!g.opaque) throw new Error('nothing built');
    // Turn 1 faces the piece east: its local +x runs north (−z), its normal points +x.
    expect(vec(g.opaque, 'position', 1).toArray()).toEqual([5, 3, 1]);
    expect(
      vec(g.opaque, 'normal', 0)
        .toArray()
        .map((v) => Math.round(v)),
    ).toEqual([1, 0, 0]);
    expect(g.decal).toBeDefined();
  });

  it('builds nothing for a chunk without pieces', () => {
    expect(buildPieces(kit, plan({}))).toEqual({});
  });
});

describe('buildBlockGeometry', () => {
  it('builds ground facing up and kerbs facing their normal, with world-space UVs', () => {
    const skins = testSkins();
    const { geometry: g } = buildBlockGeometry(
      skins,
      plan({
        ground: [{ rect: { minX: 0, maxX: 6, minZ: 0, maxZ: 3 }, y: 0.15, surface: 'paving' }],
        walls: [
          { from: { x: 0, z: 0 }, to: { x: 4, z: 0 }, bottom: 0, top: 0.15, surface: 'paving' },
        ],
      }),
      false,
    );
    expect(faceNormal(g, 0).y).toBeCloseTo(1);
    expect(faceNormal(g, 1).y).toBeCloseTo(1);
    expect(faceNormal(g, 2).z).toBeCloseTo(1); // walking east, the kerb faces south
    expect(vec(g, 'normal', 4).z).toBeCloseTo(1);
    const { layer, tile } = skins.skin('paving');
    expect(vec(g, 'uv', 2).x).toBeCloseTo(6 / tile);
    expect(Array.from(g.getAttribute('_layer').array).every((l) => l === layer)).toBe(true);
  });
});

describe('buildShadowGeometry', () => {
  it('outlines each building with four walls just inside it, up to its top, and no lid', () => {
    const g = buildShadowGeometry(
      plan({ casters: [{ rect: { minX: 0, maxX: 4, minZ: 0, maxZ: 6 }, height: 10 }] }),
    );
    expect(g.index?.count).toBe(4 * 6); // 8 triangles
    g.computeBoundingBox();
    const box = g.boundingBox;
    expect(box?.min.x).toBeCloseTo(SHADOW_INSET);
    expect(box?.max.z).toBeCloseTo(6 - SHADOW_INSET);
    expect([box?.min.y, box?.max.y]).toEqual([0, 10]);
    expect(g.getAttribute('uv')).toBeUndefined(); // positions only
  });

  it('hangs a flat piece in the air for every ledge', () => {
    const g = buildShadowGeometry(plan({}), [0, 0, 4, 1, 6, 0, 2, 4, 3, 9]);
    expect(g.index?.count).toBe(2 * 6);
    g.computeBoundingBox();
    expect([g.boundingBox?.min.y, g.boundingBox?.max.y]).toEqual([6, 9]);
  });

  it('skips buildings too thin to inset', () => {
    const g = buildShadowGeometry(
      plan({ casters: [{ rect: { minX: 0, maxX: 0.5, minZ: 0, maxZ: 6 }, height: 10 }] }),
    );
    expect(g.index?.count).toBe(0);
  });
});
