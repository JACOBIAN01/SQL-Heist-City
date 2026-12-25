import { DoubleSide, Group, Mesh, MeshBasicMaterial } from 'three';
import type { BankLayout, CityLayout, Rect } from '@heist/shared';
import { SHADOW_ONLY_LAYER } from '../../render/SunShadows';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import type { Skins } from './building/surfaces';
import { Overhead } from '../street/overhead/Overhead';
import { planOverhead } from '../street/overhead/planOverhead';
import { StreetPaint } from '../street/paint/StreetPaint';
import { planPaint, tagsOn, type Mark } from '../street/paint/planPaint';
import { Adverts } from './building/Adverts';
import { sideOf } from './building/Face';
import { houseTop } from './building/house';
import type { CityKit } from './CityKit';
import { buildBlockGeometry, buildPieces, buildShadowGeometry } from './chunkGeometry';
import { turnAlong, turnNormal, type ChunkPlan } from './plan';
import { planCity, planCityEdge } from './planCity';

export interface StreamSettings {
  /** A chunk this close to the camera (m, to its nearest edge) is drawn in full kit detail. */
  readonly detailRange: number;
  /** …and stays detailed until it is this far: the gap stops chunks flickering at the boundary. */
  readonly detailExit: number;
  /** Chunks this close are ready before the first frame; the rest follow, the nearest first. */
  readonly primeRange: number;
  /** Beyond this nothing is drawn. */
  readonly drawRange: number;
  /** Detailed chunks built per update: building one takes a few ms, so this caps a frame's hitch. */
  readonly buildsPerUpdate: number;
}

/**
 * Two streets around you in full detail. Further off a house keeps its walls, its windows with their
 * rooms and its roof (55.6, 58.2), and loses only what is smaller than a dot on the screen.
 */
export const DEFAULT_STREAM: StreamSettings = {
  detailRange: 110,
  detailExit: 130,
  primeRange: 90,
  drawRange: 1400,
  buildsPerUpdate: 1,
};

export interface StreamStats {
  readonly chunks: number;
  readonly detailed: number;
  readonly impostors: number;
  readonly hidden: number;
  /** Chunks whose detailed geometry exists (built once, kept). */
  readonly built: number;
  /** Meshes on screen this frame, before frustum culling: the city's share of draw calls. */
  readonly drawCalls: number;
}

/** What the city is made of: the kit's planters and markings, and the surfaces of its houses. */
export interface CityParts {
  readonly kit: CityKit;
  readonly skins: Skins;
  readonly material: MeshStandardNodeMaterial;
}

/** Distance (m) from (x, z) to the nearest point of a rect; 0 inside it. */
export function distanceToRect(r: Rect, x: number, z: number): number {
  const dx = Math.max(r.minX - x, 0, x - r.maxX);
  const dz = Math.max(r.minZ - z, 0, z - r.maxZ);
  return Math.hypot(dx, dz);
}

/** Shadow blocks are on a layer only shadow maps see, so it never shows. */
const SHADOW_BLOCK_MATERIAL = new MeshBasicMaterial({ side: DoubleSide });

class StreamedChunk {
  readonly group = new Group();
  detail: Mesh | undefined;
  /** The block as it looks from afar, with a tenth of the triangles. */
  readonly impostor: Mesh;
  /** Meshes of kit pieces: planters, and paint on the road. */
  pieces = 0;
  /** The buildings as plain boxes, seen only by the sun's shadow maps. */
  readonly shadow: Mesh;
  showingDetail = false;

  constructor(
    readonly plan: ChunkPlan,
    { kit, skins, material }: CityParts,
  ) {
    this.group.name = plan.id;
    this.group.userData.bounds = plan.bounds;
    const far = buildBlockGeometry(skins, plan, false);
    this.impostor = new Mesh(far.geometry, material);
    this.impostor.name = `${plan.id}-impostor`;
    this.impostor.receiveShadow = true;
    this.group.add(this.impostor);
    const { opaque, decal } = buildPieces(kit, plan);
    for (const [geometry, look] of [
      [opaque, kit.materials.opaque],
      [decal, kit.materials.decal],
    ] as const) {
      if (!geometry) continue;
      const pieces = new Mesh(geometry, look);
      pieces.receiveShadow = true;
      this.group.add(pieces);
      this.pieces++;
    }
    // Buildings cast from boxes and ledges, not from their facades: the shadow pass would otherwise draw
    // every detailed chunk a second time.
    this.shadow = new Mesh(buildShadowGeometry(plan, far.ledges), SHADOW_BLOCK_MATERIAL);
    this.shadow.name = `${plan.id}-shadow`;
    this.shadow.castShadow = true;
    this.shadow.layers.set(SHADOW_ONLY_LAYER);
    this.group.add(this.shadow);
  }

  build({ skins, material }: CityParts): void {
    const detail = new Mesh(buildBlockGeometry(skins, this.plan, true).geometry, material);
    detail.name = `${this.plan.id}-detail`;
    detail.receiveShadow = true;
    detail.visible = false;
    this.detail = detail;
    this.group.add(detail);
  }
}

/**
 * Draws the city around the camera: near chunks in full detail, the rest as stand-ins that look the
 * same from there. Detail is built on demand, a chunk at a time, so walking across the city never
 * stalls a frame for long.
 * Pattern: Proxy (the impostor stands in for a chunk's real geometry until it
 * is needed and built) — Why: the whole city in detail is several million triangles, most of them
 * smaller than a dot on the screen.
 */
export class CityStreamer {
  readonly root = new Group();
  readonly adverts: Adverts;
  /** Set by {@link createCityArt}: what hangs over the streets. */
  overhead?: Overhead;
  /** All that lies painted on the streets, also set by it. */
  paint: readonly Mark[] = [];
  private readonly chunks: StreamedChunk[];

  constructor(
    private readonly parts: CityParts,
    plans: readonly ChunkPlan[],
    private readonly settings: StreamSettings = DEFAULT_STREAM,
  ) {
    this.root.name = 'city-art';
    this.chunks = plans.map((p) => new StreamedChunk(p, parts));
    for (const c of this.chunks) this.root.add(c.group);
    this.adverts = new Adverts(plans.flatMap((p) => p.houses));
    this.root.add(this.adverts.mesh);
  }

  /** Builds every chunk the camera at (x, z) needs in detail, at once: call before the first frame. */
  prime(x: number, z: number): void {
    for (const c of this.chunks)
      if (!c.detail && distanceToRect(c.plan.bounds, x, z) < this.settings.primeRange)
        c.build(this.parts);
    this.update(x, z);
  }

  /** Call every frame with the camera's position. */
  update(x: number, z: number): void {
    const queue: { chunk: StreamedChunk; d: number }[] = [];
    for (const c of this.chunks) {
      const d = distanceToRect(c.plan.bounds, x, z);
      c.group.visible = d < this.settings.drawRange;
      const want =
        c.group.visible &&
        d < (c.showingDetail ? this.settings.detailExit : this.settings.detailRange);
      if (want && !c.detail) queue.push({ chunk: c, d });
      c.showingDetail = want && c.detail !== undefined;
      if (c.detail) c.detail.visible = c.showingDetail;
      c.impostor.visible = !c.showingDetail;
    }
    queue.sort((a, b) => a.d - b.d);
    for (const { chunk } of queue.slice(0, this.settings.buildsPerUpdate)) chunk.build(this.parts);
  }

  /** For each block, the ground under its buildings higher than this (m). */
  tallBlocks(height: number): Rect[] {
    const out: Rect[] = [];
    for (const { plan } of this.chunks) {
      const tall = plan.houses.filter((h) => houseTop(h) > height).map((h) => h.rect);
      if (tall.length > 0)
        out.push({
          minX: Math.min(...tall.map((r) => r.minX)),
          maxX: Math.max(...tall.map((r) => r.maxX)),
          minZ: Math.min(...tall.map((r) => r.minZ)),
          maxZ: Math.max(...tall.map((r) => r.maxZ)),
        });
    }
    return out;
  }

  get stats(): StreamStats {
    let detailed = 0;
    let impostors = 0;
    let hidden = 0;
    let built = 0;
    let drawCalls = 0;
    for (const c of this.chunks) {
      if (c.detail) built++;
      if (!c.group.visible) hidden++;
      else if (c.showingDetail) {
        detailed++;
        drawCalls += 1 + c.pieces;
      } else {
        impostors++;
        drawCalls += 1 + c.pieces;
      }
    }
    return { chunks: this.chunks.length, detailed, impostors, hidden, built, drawCalls };
  }
}

/** The streamed art for a city: its blocks plus the ring of buildings outside the wall. */
export function createCityArt(
  parts: CityParts,
  city: CityLayout,
  bankLayouts: ReadonlyMap<number, BankLayout>,
  settings: StreamSettings = DEFAULT_STREAM,
): CityStreamer {
  const plans = planCity(city, bankLayouts);
  const art = new CityStreamer(parts, [...plans, ...planCityEdge(city)], settings);
  const paint = [...planPaint(city), ...tagsOn(bareWalls(plans), String(city.settings.seed))];
  art.root.add(new StreetPaint(paint).mesh);
  art.paint = paint;
  art.overhead = new Overhead(planOverhead(city));
  art.root.add(art.overhead.root);
  return art;
}

/** The walls that carry a painted advert: they have no windows, so there is room under it. */
function bareWalls(plans: readonly ChunkPlan[]) {
  return plans.flatMap((p) =>
    p.houses.flatMap((h) =>
      h.sides.flatMap((side) => {
        if (!side.mural) return [];
        const { x, z } = sideOf(h.rect, side.turn);
        const [a, n] = [turnAlong(side.turn), turnNormal(side.turn)];
        const { middle, width } = side.mural;
        return [{ x: x + a.x * middle, z: z + a.z * middle, nx: n.x, nz: n.z, wide: width }];
      }),
    ),
  );
}
