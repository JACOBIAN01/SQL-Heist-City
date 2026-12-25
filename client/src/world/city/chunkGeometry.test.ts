import { describe, expect, it } from 'vitest';
import { Vector3, type BufferAttribute, type BufferGeometry } from 'three';
import { testSkins } from './building/testSkins';
import { buildBlockGeometry, buildShadowGeometry, SHADOW_INSET } from './chunkGeometry';
import type { ChunkPlan } from './plan';

const plan = (over: Partial<ChunkPlan>): ChunkPlan => ({
  id: 'c',
  bounds: { minX: 0, maxX: 10, minZ: 0, maxZ: 10 },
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
