import { BufferAttribute, BufferGeometry } from 'three';
import { buildHouse } from './building/buildHouse';
import { CityGeometry } from './building/CityGeometry';
import { Solids } from './building/Solids';
import type { Skins } from './building/surfaces';
import type { HouseRange } from './HouseTarget';
import { wallNormal, type ChunkPlan, type WallQuad } from './plan';

/** A chunk's own geometry, and what throws shadows from its walls (see CityGeometry.ledges). */
export interface BlockGeometry {
  readonly geometry: BufferGeometry;
  readonly ledges: readonly number[];
  /** Which triangles belong to which house. */
  readonly houses: readonly HouseRange[];
}

/** How far (m) a shadow block sits inside its building, so recessed windows on a sunlit wall stay lit. */
export const SHADOW_INSET = 0.3;

/**
 * Each building of a chunk as four plain walls (positions only, 8
 * triangles) up to its cornice, for the sun's shadow map. Buildings cast
 * their shadows from these rather than from their detailed facades: the
 * outline casts almost the same shadow for a tiny share of the triangles.
 * No lid: a lid would shade the roof it sits above; open, the walls shade
 * a strip of roof like a real parapet.
 */
export function buildShadowGeometry(
  plan: ChunkPlan,
  /** Cornices, balconies and fire escapes, as CityGeometry noted them. */
  ledges: readonly number[] = [],
  inset = SHADOW_INSET,
): BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  for (const { rect, height } of plan.casters) {
    const x0 = rect.minX + inset;
    const x1 = rect.maxX - inset;
    const z0 = rect.minZ + inset;
    const z1 = rect.maxZ - inset;
    const top = height;
    if (x1 <= x0 || z1 <= z0 || top <= 0) continue;
    const base = position.length / 3;
    // Four ground corners, then the same four at the top.
    for (const y of [0, top]) position.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0);
    for (let k = 0; k < 4; k++) {
      const a = base + k;
      const b = base + ((k + 1) % 4);
      index.push(a, b, b + 4, a, b + 4, a + 4);
    }
  }
  // A flat piece in the air is enough for the shadow under it.
  for (let i = 0; i + 4 < ledges.length; i += 5) {
    const [x0, z0, x1, z1, y] = ledges.slice(i, i + 5) as [number, number, number, number, number];
    const base = position.length / 3;
    position.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0);
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * The ground, the kerbs and the houses of one chunk in a single geometry. `fine` is for the streets
 * around you; without it the same houses are drawn with a tenth of the triangles.
 */
export function buildBlockGeometry(skins: Skins, plan: ChunkPlan, fine: boolean): BlockGeometry {
  const out = new CityGeometry();
  const solids = new Solids(out);
  for (const q of plan.ground) solids.flat(skins.skin(q.surface), q.rect, q.y);
  for (const w of plan.walls) appendWall(out, w, skins);
  const houses = plan.houses.map((house) => {
    const first = out.indices;
    buildHouse(out, skins, house, fine);
    return { rect: house.rect, first, count: out.indices - first };
  });
  return { geometry: out.build(), ledges: out.ledges, houses };
}

/** A vertical rectangle facing wallNormal(w). */
function appendWall(out: CityGeometry, w: WallQuad, skins: Skins): void {
  const skin = skins.skin(w.surface);
  const n = wallNormal(w);
  const length = Math.hypot(w.to.x - w.from.x, w.to.z - w.from.z);
  const k = 1 / skin.tile;
  for (const [p, y, along] of [
    [w.from, w.bottom, 0],
    [w.to, w.bottom, length],
    [w.to, w.top, length],
    [w.from, w.top, 0],
  ] as const)
    out.vertex(p.x, y, p.z, n.x, 0, n.z, along * k, -y * k, skin);
  out.closeQuad();
}
