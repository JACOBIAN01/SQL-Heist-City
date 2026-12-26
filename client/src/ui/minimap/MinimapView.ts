import type { CityLayout, GameMap, OutskirtsLayout, Rect } from '@heist/shared';
import { h } from '../dom';
import { drawMarker, drawSearchArea, MAP_COLOURS, MAP_FONT } from './markerArt';
import { pinToRim, project, type Marker } from './minimapModel';

/** Minimap size on screen (CSS px) and how much of the world it shows (m, centre to rim). */
const SIZE = 180;
const RANGE = 110;
const PX_PER_M = SIZE / 2 / RANGE;
/** The street plan is drawn once at this resolution, then turned and scaled each frame. */
const BASE_PX_PER_M = 2;
const MAX_BASE_PX = 1024;

const COLOURS = MAP_COLOURS;

/** Boxes at street level this tall or more are walls and buildings on the plan. */
const SOLID = 1.2;
const LOW = 0.3;

/**
 * Draws the street plan once: streets, sidewalks and building footprints from
 * the map's colliders, so it works for the city and the test maps alike.
 */
export function drawStreetPlan(ctx: CanvasRenderingContext2D, map: GameMap, pxPerM: number): void {
  const half = map.halfSize;
  ctx.fillStyle = COLOURS.street;
  ctx.fillRect(0, 0, half * 2 * pxPerM, half * 2 * pxPerM);
  const rect = (b: Rect) =>
    ctx.fillRect(
      (b.minX + half) * pxPerM,
      (b.minZ + half) * pxPerM,
      (b.maxX - b.minX) * pxPerM,
      (b.maxZ - b.minZ) * pxPerM,
    );
  if (map.city?.outskirts) drawCountry(map.city, map.city.outskirts, half, ctx, rect);
  ctx.fillStyle = COLOURS.sidewalk;
  for (const b of map.boxes) if (b.kind === 'kerb') rect(b);
  ctx.fillStyle = COLOURS.building;
  for (const b of map.boxes)
    if (b.minY <= LOW && b.maxY >= SOLID && b.kind !== 'kerb' && b.kind !== 'ramp') rect(b);
  ctx.fillStyle = COLOURS.ramp;
  for (const r of map.ground?.ramps ?? []) rect(r.rect);
}

/** Land, hills, beach and sea, then the highway ring and the streets that run out to it. */
function drawCountry(
  city: CityLayout,
  o: OutskirtsLayout,
  half: number,
  ctx: CanvasRenderingContext2D,
  rect: (r: Rect) => void,
): void {
  const fill = (color: string, minX: number, minZ: number, maxX: number, maxZ: number) => {
    ctx.fillStyle = color;
    rect({ minX, maxX, minZ, maxZ });
  };
  const c = city.halfSize;
  const r = o.road;
  const w = o.roadWidth / 2;
  const { from, shoreZ } = o.ground.hills;
  fill(COLOURS.hill, -half, -half, half, half);
  fill(COLOURS.land, -from, -from, from, o.sandZ);
  fill(COLOURS.land, -half, shoreZ, half, o.sandZ);
  fill(COLOURS.sand, -half, o.sandZ, half, o.waterZ);
  fill(COLOURS.sea, -half, o.waterZ, half, half);
  fill(COLOURS.pier, o.pier.minX, o.pier.minZ, o.pier.maxX, o.pier.maxZ);
  for (const s of [-r, r]) {
    fill(COLOURS.street, -r - w, s - w, r + w, s + w);
    fill(COLOURS.street, s - w, -r - w, s + w, r + w);
  }
  const street = city.settings.streetWidth / 2;
  for (const l of city.streetLinesX) fill(COLOURS.street, l - street, -r, l + street, r);
  for (const l of city.streetLinesZ) fill(COLOURS.street, -r, l - street, r, l + street);
  fill(COLOURS.street, -c, -c, c, c);
}

/** The street plan drawn once into its own canvas, `pxPerM` pixels to the metre. */
export function streetPlanCanvas(map: GameMap, pxPerM: number): HTMLCanvasElement {
  const plan = document.createElement('canvas');
  plan.width = plan.height = Math.ceil(map.halfSize * 2 * pxPerM);
  const pctx = plan.getContext('2d');
  if (pctx) drawStreetPlan(pctx, map, pxPerM);
  return plan;
}

/**
 * The HUD minimap: a round window on the street plan that turns with the
 * player (who stays at the centre, facing up), with every bank's vault
 * progress, the safehouses and loose cash on it. Banks and safehouses out of
 * range sit on the rim, pointing the way.
 */
export class MinimapView {
  readonly root: HTMLElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly plan: HTMLCanvasElement | undefined;
  private readonly basePxPerM: number;

  constructor(
    host: HTMLElement,
    private readonly map: GameMap,
  ) {
    const canvas = h('canvas', { class: 'hud-minimap' });
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    this.root = canvas;
    host.append(canvas);
    this.ctx = canvas.getContext('2d');
    this.ctx?.scale(dpr, dpr);
    this.basePxPerM = Math.min(BASE_PX_PER_M, MAX_BASE_PX / (map.halfSize * 2));
    if (this.ctx) this.plan = streetPlanCanvas(map, this.basePxPerM);
  }

  draw(
    player: { x: number; z: number; yaw: number },
    markers: readonly Marker[],
    nowSeconds: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const r = SIZE / 2;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.save();
    ctx.beginPath();
    ctx.arc(r, r, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = COLOURS.street;
    ctx.fillRect(0, 0, SIZE, SIZE);
    // The plan, turned so the player's heading is up, scaled from plan pixels to minimap pixels.
    if (this.plan) {
      ctx.save();
      ctx.translate(r, r);
      ctx.rotate(player.yaw);
      ctx.scale(PX_PER_M / this.basePxPerM, PX_PER_M / this.basePxPerM);
      ctx.translate(
        -(player.x + this.map.halfSize) * this.basePxPerM,
        -(player.z + this.map.halfSize) * this.basePxPerM,
      );
      ctx.drawImage(this.plan, 0, 0);
      ctx.restore();
    }
    ctx.translate(r, r);
    for (const m of markers) this.marker(ctx, m, player, nowSeconds, r);
    // The player: an arrow pointing up (the way they face).
    ctx.fillStyle = COLOURS.player;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    // North, on the rim.
    const north = project(0, -1, player.yaw, 1);
    const len = Math.hypot(north.x, north.y) || 1;
    ctx.fillStyle = COLOURS.player;
    ctx.font = `bold 12px ${MAP_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', (north.x / len) * (r - 9), (north.y / len) * (r - 9));
    ctx.restore();
  }

  private marker(
    ctx: CanvasRenderingContext2D,
    m: Marker,
    player: { x: number; z: number; yaw: number },
    now: number,
    r: number,
  ): void {
    const raw = project(m.x - player.x, m.z - player.z, player.yaw, PX_PER_M);
    if (m.kind === 'search') {
      drawSearchArea(ctx, raw, (m.radius ?? 0) * PX_PER_M, now);
      return;
    }
    const rim = r - 10;
    const at = m.pinned ? pinToRim(raw, rim) : raw;
    if (!m.pinned && Math.hypot(at.x, at.y) > r) return;
    drawMarker(ctx, m, at, now);
  }
}
