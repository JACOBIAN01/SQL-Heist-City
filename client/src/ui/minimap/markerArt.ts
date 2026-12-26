import type { MapPoint, Marker } from './minimapModel';

/** Map colours shared by the minimap and the full-screen map (warm greys and amber banks, 39.8). */
/** The bundled display face (ui/style/look.css) for labels on both maps. */
export const MAP_FONT = "Oswald, 'Arial Narrow', sans-serif";

export const MAP_COLOURS = {
  street: '#26252a',
  sidewalk: '#55525a',
  building: '#8f8a82',
  land: '#3d4a30',
  hill: '#5b5b41',
  sand: '#9c8a62',
  sea: '#1d4452',
  pier: '#8a6844',
  ramp: '#e0a23a',
  bankRing: '#ffa31a',
  alert: '#ff4d4d',
  safehouse: '#3ddc84',
  hospital: '#e5484d',
  bag: '#ffd34d',
  cache: '#ffb300',
  roadblock: '#ff4d4d',
  intel: '#4fc3f7',
  ghost: '#e8f4ff',
  wanted: '#ff6a00',
  search: '#5c8dff',
  mate: '#3ec1d3',
  foe: '#ff4d4d',
  objective: '#ffd34d',
  player: '#ffffff',
};

/** The circle the police search (44.2): get out of it and stay out of sight. */
export function drawSearchArea(
  ctx: CanvasRenderingContext2D,
  at: { readonly x: number; readonly y: number },
  radius: number,
  now: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
  ctx.globalAlpha = 0.16 + 0.07 * Math.sin(now * 5);
  ctx.fillStyle = MAP_COLOURS.search;
  ctx.fill();
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = MAP_COLOURS.search;
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws one marker's symbol centred on `at` (canvas pixels): banks with their
 * tier and a ring filling as locks open, safehouses, the hospital, bags, the
 * wanted and the tutorial's objective. Shared by the minimap and the full map,
 * so a symbol means the same thing on both.
 * Pattern: Strategy (one drawing per marker kind) — Why: a new kind of marker
 * is one more case here, and both maps pick it up.
 */
export function drawMarker(
  ctx: CanvasRenderingContext2D,
  m: Marker,
  at: MapPoint,
  now: number,
): void {
  const label = (text: string, colour: string, size: number) => {
    ctx.fillStyle = colour;
    ctx.font = `bold ${size}px ${MAP_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, at.x, at.y + 0.5);
  };
  switch (m.kind) {
    case 'bag':
      ctx.fillStyle = MAP_COLOURS.bag;
      ctx.beginPath();
      ctx.arc(at.x, at.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      return;
    case 'ghost':
      // The ghost: a white dot with a pale ring.
      ctx.strokeStyle = 'rgba(232,244,255,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(at.x, at.y, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = MAP_COLOURS.ghost;
      ctx.beginPath();
      ctx.arc(at.x, at.y, 3, 0, Math.PI * 2);
      ctx.fill();
      return;
    case 'intel':
      // A place a query found: a cyan ring.
      ctx.strokeStyle = MAP_COLOURS.intel;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(at.x, at.y, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = MAP_COLOURS.intel;
      ctx.beginPath();
      ctx.arc(at.x, at.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
      return;
    case 'roadblock':
      // A red cross: the police are holding this street.
      ctx.strokeStyle = MAP_COLOURS.roadblock;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(at.x - 6, at.y - 6);
      ctx.lineTo(at.x + 6, at.y + 6);
      ctx.moveTo(at.x + 6, at.y - 6);
      ctx.lineTo(at.x - 6, at.y + 6);
      ctx.stroke();
      return;
    case 'cache':
      // A hidden cache: a gold diamond with a question mark.
      ctx.fillStyle = MAP_COLOURS.cache;
      ctx.beginPath();
      ctx.moveTo(at.x, at.y - 6);
      ctx.lineTo(at.x + 6, at.y);
      ctx.lineTo(at.x, at.y + 6);
      ctx.lineTo(at.x - 6, at.y);
      ctx.closePath();
      ctx.fill();
      label('?', '#3a2600', 12);
      return;
    case 'wanted':
      // A price on their head: an orange diamond with a dollar sign.
      ctx.fillStyle = MAP_COLOURS.wanted;
      ctx.beginPath();
      ctx.moveTo(at.x, at.y - 8);
      ctx.lineTo(at.x + 7, at.y);
      ctx.lineTo(at.x, at.y + 8);
      ctx.lineTo(at.x - 7, at.y);
      ctx.closePath();
      ctx.fill();
      label('$', '#1a0a00', 12);
      return;
    case 'mate':
      // A squad-mate: a teal disc with their initial.
      ctx.fillStyle = MAP_COLOURS.mate;
      ctx.beginPath();
      ctx.arc(at.x, at.y, 6, 0, Math.PI * 2);
      ctx.fill();
      label((m.name ?? '?').slice(0, 1).toUpperCase(), '#04262b', 12);
      return;
    case 'foe':
      // A rival the lookout sees: a small red triangle.
      ctx.fillStyle = MAP_COLOURS.foe;
      ctx.beginPath();
      ctx.moveTo(at.x, at.y - 5);
      ctx.lineTo(at.x + 4.5, at.y + 4);
      ctx.lineTo(at.x - 4.5, at.y + 4);
      ctx.closePath();
      ctx.fill();
      return;
    case 'objective':
      // The tutorial's "go here": a pulsing yellow ring.
      ctx.strokeStyle = MAP_COLOURS.objective;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(at.x, at.y, 6 + 2 * Math.sin(now * 4), 0, Math.PI * 2);
      ctx.stroke();
      return;
    case 'safehouse':
      ctx.fillStyle = MAP_COLOURS.safehouse;
      ctx.fillRect(at.x - 5, at.y - 5, 10, 10);
      label('S', '#05210f', 12);
      return;
    case 'hospital':
      ctx.fillStyle = MAP_COLOURS.hospital;
      ctx.fillRect(at.x - 6, at.y - 6, 12, 12);
      label('H', '#ffffff', 12);
      return;
    case 'bank':
      drawBank(ctx, m, at, now);
      return;
  }
}

/** A bank: its tier in a dark disc, a ring filling as locks open, red pulses while the alarm rings. */
function drawBank(ctx: CanvasRenderingContext2D, m: Marker, at: MapPoint, now: number): void {
  const locks = m.locks ?? 0;
  const opened = m.opened ?? 0;
  const open = locks > 0 && opened >= locks;
  if (m.alert) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 8);
    ctx.strokeStyle = MAP_COLOURS.alert;
    ctx.globalAlpha = 0.4 + 0.6 * pulse;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(at.x, at.y, 11 + 3 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = m.closed ? 0.45 : 1;
  ctx.fillStyle = open ? MAP_COLOURS.bankRing : '#15181d';
  ctx.beginPath();
  ctx.arc(at.x, at.y, 7, 0, Math.PI * 2);
  ctx.fill();
  if (locks > 0 && opened > 0 && !open) {
    ctx.strokeStyle = MAP_COLOURS.bankRing;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(at.x, at.y, 8.5, -Math.PI / 2, -Math.PI / 2 + (opened / locks) * Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = open ? '#15181d' : MAP_COLOURS.bankRing;
  ctx.font = `bold 12px ${MAP_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(m.tier ?? ''), at.x, at.y + 0.5);
  if (m.closed) {
    // A slash through it: out of play.
    ctx.strokeStyle = MAP_COLOURS.alert;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(at.x - 8, at.y + 8);
    ctx.lineTo(at.x + 8, at.y - 8);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
