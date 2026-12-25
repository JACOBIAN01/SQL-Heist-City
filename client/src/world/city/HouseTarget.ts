import type { BufferAttribute, BufferGeometry, Mesh } from 'three';
import type { Rect, Vec3 } from '@heist/shared';
import { traceMesh } from '../../render/action/traceMesh';
import type { Pane, Struck, Target } from '../../render/action/targets';
import type { Stuff } from '../../render/action/stuff';
import { SPECIAL } from './building/CityGeometry';
import type { Skins, Surface } from './building/surfaces';

/** Where the triangles of one house are in the index of its block. */
export interface HouseRange {
  readonly rect: Rect;
  readonly first: number;
  readonly count: number;
}

/** A block of houses as it is drawn close by; `detail` is missing until it has been built. */
export interface DrawnBlock {
  readonly plan: { readonly id: string; readonly bounds: Rect };
  readonly detail: Mesh | undefined;
  readonly houses: readonly HouseRange[];
}

/** Balconies, fire escapes and awnings stand this far (m) out of a house. */
const REACHES_OUT = 1.6;
/** Glass this small (m) stays where it is. */
const LEAST = 0.3;

const MADE_OF: Readonly<Record<Surface, Stuff>> = {
  brickRed: 'brick',
  brickBrown: 'brick',
  brickDark: 'brick',
  brickPainted: 'brick',
  limestone: 'stone',
  granite: 'stone',
  concrete: 'stone',
  concreteOld: 'stone',
  stucco: 'plaster',
  plaster: 'plaster',
  corrugated: 'metal',
  metal: 'metal',
  shutter: 'metal',
  planks: 'wood',
  felt: 'tar',
  gravel: 'stone',
  asphalt: 'tar',
  asphaltFine: 'tar',
  paving: 'stone',
  pavers: 'stone',
  turf: 'earth',
  earth: 'earth',
  sand: 'earth',
  rock: 'stone',
};

/** The colour of a splinter, by the layer of its pane. */
const GLASS: Readonly<Record<number, number>> = {
  [SPECIAL.glassBlue]: 0x9fc0d6,
  [SPECIAL.glassGreen]: 0x9cc4b4,
  [SPECIAL.glassBronze]: 0xb79c7c,
  [SPECIAL.glassSilver]: 0xc6ced4,
};
const CLEAR = 0xcfe2dc;

const inside = (r: Rect, x: number, z: number, by: number): boolean =>
  x > r.minX - by && x < r.maxX + by && z > r.minZ - by && z < r.maxZ + by;

/** The houses, as bullets and blasts meet them: every brick wall, sill, railing and window. */
export class HouseTarget implements Target {
  constructor(
    private readonly blocks: readonly DrawnBlock[],
    private readonly skins: Pick<Skins, 'surfaceOf'>,
  ) {}

  strike(from: Vec3, way: Vec3, reach: number): Struck | undefined {
    const [x, z] = [from.x + (way.x * reach) / 2, from.z + (way.z * reach) / 2];
    const by = REACHES_OUT + reach / 2;
    let best: Struck | undefined;
    for (const block of this.blocks) {
      const geometry = block.detail?.geometry;
      if (!geometry || !inside(block.plan.bounds, x, z, by)) continue;
      for (const house of block.houses) {
        if (!inside(house.rect, x, z, by)) continue;
        const hit = traceMesh(geometry, from, way, best?.far ?? reach, house.first, house.count);
        if (!hit) continue;
        const corner = geometry.index?.getX(hit.corner) ?? 0;
        const layer = Math.round(geometry.getAttribute('_layer').getX(corner));
        const pane = layer >= SPECIAL.glass ? this.pane(block, geometry, corner) : undefined;
        best = {
          far: hit.far,
          x: from.x + way.x * hit.far,
          y: from.y + way.y * hit.far,
          z: from.z + way.z * hit.far,
          nx: hit.nx,
          ny: hit.ny,
          nz: hit.nz,
          stuff: layer >= SPECIAL.glow ? 'glass' : MADE_OF[this.skins.surfaceOf(layer)],
          ...(pane ? { pane } : {}),
        };
      }
    }
    return best;
  }

  panesNear(at: Vec3, radius: number): Pane[] {
    const out: Pane[] = [];
    for (const block of this.blocks) {
      const geometry = block.detail?.geometry;
      if (!geometry?.index || !inside(block.plan.bounds, at.x, at.z, radius)) continue;
      const layer = geometry.getAttribute('_layer');
      const place = geometry.getAttribute('position');
      for (const { rect, first, count } of block.houses) {
        if (!inside(rect, at.x, at.z, radius)) continue;
        // Panes are single squares: two triangles, six corners of the index.
        for (let i = first; i < first + count; i += 3) {
          const a = geometry.index.getX(i);
          if (layer.getX(a) < SPECIAL.glass || geometry.index.getX(i + 1) !== a + 1) continue;
          const far = Math.hypot(place.getX(a) - at.x, place.getY(a) - at.y, place.getZ(a) - at.z);
          if (far > radius) continue;
          const pane = this.pane(block, geometry, a);
          if (pane && !pane.broken) out.push(pane);
        }
      }
    }
    return out;
  }

  /** The pane whose first corner this is (see Face.pane): foot left, foot right, top right, top left. */
  private pane(block: DrawnBlock, geometry: BufferGeometry, a: number): Pane | undefined {
    const place = geometry.getAttribute('position');
    const layers = geometry.getAttribute('_layer') as BufferAttribute;
    const [x0, y0, z0] = [place.getX(a), place.getY(a), place.getZ(a)];
    const [dx, dz] = [place.getX(a + 1) - x0, place.getZ(a + 1) - z0];
    const wide = Math.hypot(dx, dz);
    const tall = place.getY(a + 3) - y0;
    if (wide < LEAST || tall < LEAST) return undefined;
    const layer = Math.round(layers.getX(a));
    const normal = geometry.getAttribute('normal');
    return {
      key: `${block.plan.id}:${a}`,
      x: x0 + dx / 2,
      y: y0 + tall / 2,
      z: z0 + dz / 2,
      ax: dx / wide,
      az: dz / wide,
      nx: Math.round(normal.getX(a)),
      nz: Math.round(normal.getZ(a)),
      wide,
      tall,
      colour: GLASS[layer] ?? CLEAR,
      // The thick glass of a lobby takes more than a bedroom window.
      holds: wide * tall > 3 ? 5 : 2,
      flat: true,
      get broken() {
        return layers.getX(a) === SPECIAL.open;
      },
      setBroken: (broken) => {
        for (let k = 0; k < 4; k++) layers.setX(a + k, broken ? SPECIAL.open : layer);
        layers.addUpdateRange(a, 4);
        layers.needsUpdate = true;
      },
    };
  }
}
