import { SeededRng, type Rect, type Rng } from '@heist/shared';
import type { Turn } from '../plan';
import { SPECIAL, type GlassLayer, type Room, type Skin, type Tint } from './CityGeometry';
import { Face } from './Face';
import { houseTop, type HousePlan, type HouseSide } from './house';
import { buildRoof, mast } from './roofs';
import type { Solids } from './Solids';
import { shrink } from './Solids';
import type { TowerId } from './styles';
import type { Skins } from './surfaces';

/** One block of a tower: towers grow thinner toward the top. */
export interface Tier {
  readonly rect: Rect;
  readonly from: number;
  readonly to: number;
}

/** The narrowest a tower gets (m). */
const SLIM = 9;

/** Cuts a tower into blocks (storeys `from` … `to`). Only stone ones step back more than once. */
export function tiersOf(plan: HousePlan): Tier[] {
  // Dice of its own: the shadow of a tower asks for its blocks too.
  const rng = new SeededRng(`${plan.seed}-tiers`);
  const { rect, storeys } = plan;
  const steps = plan.style === 'deco' ? (storeys > 24 ? 3 : 2) : storeys > 20 ? 1 : 0;
  const cuts = Array.from({ length: 3 }, () => 1.4 + rng.next() * 1.3);
  const at = plan.style === 'deco' ? [0.42, 0.7, 0.87] : [0.82];
  const out: Tier[] = [];
  let from = 0;
  let now = rect;
  for (let i = 0; i < steps; i++) {
    const next = shrink(now, cuts[i] ?? 1.5);
    if (Math.min(next.maxX - next.minX, next.maxZ - next.minZ) < SLIM) break;
    const to = Math.round(storeys * (at[i] ?? 0.9));
    out.push({ rect: now, from, to });
    [now, from] = [next, to];
  }
  out.push({ rect: now, from, to: storeys });
  return out;
}

interface TowerSkins {
  readonly pier: Skin;
  readonly spandrel: Skin;
  readonly metal: Skin;
  readonly foot: Skin;
  readonly glass: GlassLayer;
}

function towerSkins(style: TowerId, skins: Skins, rng: Rng): TowerSkins {
  const steel = rng.pick([
    [0.07, 0.075, 0.08],
    [0.62, 0.64, 0.66],
    [0.3, 0.24, 0.17],
  ] as const);
  const stones = [
    skins.skin('limestone'),
    skins.skin('limestone', [0.88, 0.8, 0.72]),
    skins.skin('brickBrown', [0.95, 0.85, 0.75]),
    skins.skin('stucco', [0.72, 0.7, 0.66]),
  ];
  const stone = rng.pick(stones);
  const colour: GlassLayer = rng.pick([
    SPECIAL.glassBlue,
    SPECIAL.glassGreen,
    SPECIAL.glassBronze,
    SPECIAL.glassSilver,
  ]);
  // The strips between the floors are of the same glass, darker.
  const strips: Record<GlassLayer, Tint> = {
    [SPECIAL.glassBlue]: [0.1, 0.15, 0.2],
    [SPECIAL.glassGreen]: [0.07, 0.13, 0.115],
    [SPECIAL.glassBronze]: [0.12, 0.085, 0.055],
    [SPECIAL.glassSilver]: [0.12, 0.13, 0.14],
    [SPECIAL.glass]: [0.05, 0.06, 0.07],
  };
  return {
    pier:
      style === 'glass'
        ? skins.skin('metal', steel)
        : style === 'deco'
          ? stone
          : skins.skin(
              'concrete',
              rng.pick([
                [1, 1, 1],
                [0.7, 0.68, 0.66],
              ] as const),
            ),
    spandrel:
      style === 'glass'
        ? { layer: SPECIAL.blind, tile: 1, tint: strips[colour] }
        : style === 'deco'
          ? skins.skin('metal', [0.16, 0.17, 0.17])
          : skins.skin('concrete', [0.75, 0.75, 0.74]),
    metal: skins.skin('metal', steel),
    foot: skins.skin(
      'granite',
      rng.pick([
        [1, 1, 1],
        [0.6, 0.58, 0.58],
      ] as const),
    ),
    glass: style === 'glass' ? colour : SPECIAL.glass,
  };
}

const AFAR = 0.05;

/**
 * A tower: a lobby, floors of offices behind glass, steps back as it rises, and machines and a mast
 * on top. The game's own walls end somewhere inside it; all above is only looked at.
 */
export function buildTower(solids: Solids, skins: Skins, plan: HousePlan, rng: Rng, fine: boolean) {
  const style = plan.style as TowerId;
  const h = plan.storeyHeight;
  const look = towerSkins(style, skins, rng);
  const tiers = tiersOf(plan);
  tiers.forEach((tier, i) => {
    for (const side of plan.sides) {
      // Higher up it stands free of its neighbours.
      const from = Math.max(tier.from, i === 0 ? side.hiddenStoreys : 0);
      if (from >= tier.to) continue;
      const f = new Face(solids.out, tier.rect, side.turn);
      if (from === 0) lobby(f, look, side, h, rng, fine);
      floors(f, style, look, Math.max(1, from), tier.to, h, rng, fine);
      edge(f, look, tier.to * h, style);
    }
    const next = tiers[i + 1];
    if (next) solids.flat(skins.skin('gravel'), tier.rect, tier.to * h);
  });
  const last = tiers[tiers.length - 1] as Tier;
  const top = houseTop(plan);
  buildRoof(solids, skins, shrink(last.rect, 0.3), top, false, rng, fine);
  penthouse(solids, look, skins, last.rect, top, rng, plan);
}

/** The ground floor: granite, and glass from the floor up between its pillars. */
function lobby(f: Face, look: TowerSkins, side: HouseSide, h: number, rng: Rng, fine: boolean) {
  const count = Math.max(1, Math.round(f.length / 4));
  const width = f.length / count;
  const rooms = Array.from({ length: count }, () => ({ own: rng.next(), taste: rng.next() }));
  f.panel(look.foot, { u0: 0, u1: f.length, v0: 0, v1: h }, 0, 0.7);
  f.box(look.foot, { u0: 0, u1: f.length, v0: h - 0.35, v1: h + 0.05 }, 0, 0.22);
  rooms.forEach(({ own, taste }, i) => {
    const at = (i + 0.5) * width;
    const half = width / 2 - 0.4;
    const free = !side.shops.some((s) => at - half < s.to && at + half > s.from);
    if (free && side.street) {
      const pane = { u0: at - half, u1: at + half, v0: 0.12, v1: h - 0.42 };
      f.pane(SPECIAL.glass, pane, AFAR, {
        middle: at,
        floor: 0.05,
        width,
        own,
        taste,
        office: true,
      });
      if (fine)
        for (let k = 0; k <= 3; k++) {
          const u = pane.u0 + ((pane.u1 - pane.u0) * k) / 3;
          f.box(look.metal, { u0: u - 0.03, u1: u + 0.03, v0: 0, v1: h - 0.4 }, 0, 0.12);
        }
    }
    if (side.street)
      f.box(look.foot, { u0: i * width, u1: i * width + 0.36, v0: 0, v1: h - 0.35 }, 0, 0.16);
  });
}

function floors(
  f: Face,
  style: TowerId,
  look: TowerSkins,
  from: number,
  to: number,
  h: number,
  rng: Rng,
  fine: boolean,
): void {
  const bay = style === 'glass' ? 1.55 : style === 'deco' ? 2.5 : 3.4;
  const count = Math.max(2, Math.round(f.length / bay));
  const width = f.length / count;
  // Glass starts this high above the floor, and ends here.
  const [sill, head] =
    style === 'glass' ? [0.55, 2.85] : style === 'deco' ? [0.85, 2.6] : [0.7, 2.5];
  const all = { u0: 0, u1: f.length, v0: from * h, v1: to * h };
  f.panel(style === 'grid' ? look.pier : look.spandrel, all);
  // Offices are wider than one pane of a glass front.
  const perRoom = style === 'glass' ? 3 : 1;
  const margin = style === 'glass' ? 0 : style === 'deco' ? 0.38 : 0.3;
  for (let s = from; s < to; s++) {
    const floor = s * h;
    let room: Room | undefined;
    for (let i = 0; i < count; i++) {
      if (i % perRoom === 0) {
        const last = Math.min(count, i + perRoom);
        room = {
          middle: ((i + last) / 2) * width,
          floor: floor + 0.12,
          width: (last - i) * width,
          own: rng.next(),
          taste: rng.next(),
          office: style !== 'grid',
        };
      }
      f.pane(
        look.glass,
        {
          u0: i * width + margin,
          u1: (i + 1) * width - margin,
          v0: floor + sill,
          v1: floor + head,
        },
        AFAR,
        room as Room,
      );
    }
    if (style === 'glass')
      f.box(look.metal, { u0: 0, u1: f.length, v0: floor - 0.06, v1: floor + 0.02 }, 0, 0.12, [
        'front',
        'top',
        'bottom',
      ]);
    if (style === 'grid') f.ledge(0, f.length, 0.55, floor);
    if (style === 'grid')
      f.box(look.pier, { u0: 0, u1: f.length, v0: floor - 0.3, v1: floor + 0.35 }, 0, 0.55, [
        'front',
        'top',
        'bottom',
      ]);
    if (style === 'deco' && fine)
      for (let i = 0; i < count; i++) {
        // Ribs on the metal between two windows.
        const u = (i + 0.5) * width;
        for (const d of [-0.35, 0, 0.35])
          f.box(
            look.spandrel,
            { u0: u + d - 0.05, u1: u + d + 0.05, v0: floor - 0.38, v1: floor + 0.82 },
            0,
            0.09,
            ['front', 'left', 'right'],
          );
      }
  }
  // Uprights run past all floors in one piece.
  const [thick, out] =
    style === 'glass' ? [0.07, 0.17] : style === 'deco' ? [0.72, 0.3] : [0.42, 0.55];
  const each = style === 'glass' && !fine ? 2 : 1;
  for (let i = 0; i <= count; i += each) {
    const heavy = style !== 'glass' && (i === 0 || i === count) ? thick * 1.5 : thick;
    const u = Math.min(f.length - heavy / 2, Math.max(heavy / 2, i * width));
    f.box(
      look.pier,
      {
        u0: u - heavy / 2,
        u1: u + heavy / 2,
        v0: from * h,
        v1: to * h + (style === 'deco' ? 0.6 : 0),
      },
      0,
      out,
      ['front', 'left', 'right', 'top'],
    );
  }
}

/** The wall round the roof of a block. */
function edge(f: Face, look: TowerSkins, y: number, style: TowerId): void {
  const area = { u0: 0, u1: f.length, v0: y, v1: y + 1 };
  const skin = style === 'glass' ? look.metal : look.pier;
  f.panel(skin, area);
  f.box(skin, area, -0.3, 0, ['back']);
  f.box(skin, { ...area, v0: y + 1, v1: y + 1.12 }, -0.36, 0.1, [
    'front',
    'back',
    'left',
    'right',
    'top',
    'bottom',
  ]);
}

/** Machine rooms behind louvres; on the tallest a mast, and a band of light at night. */
function penthouse(
  solids: Solids,
  look: TowerSkins,
  skins: Skins,
  roof: Rect,
  y: number,
  rng: Rng,
  plan: HousePlan,
): void {
  const [luck, lightLuck] = [rng.next(), rng.next()];
  const w = Math.min(roof.maxX - roof.minX, roof.maxZ - roof.minZ);
  if (w < 8) return;
  const body = shrink(roof, w * 0.24);
  const louvre = skins.skin('shutter', [0.3, 0.31, 0.32], 1.6);
  solids.box(louvre, body, y, y + 4.2, skins.skin('gravel'));
  solids.box(look.pier, shrink(body, -0.12), y + 4.2, y + 4.5);
  const tall = plan.storeys > 26 || plan.landmark !== undefined;
  if (lightLuck < 0.5 || plan.landmark) {
    const glow: Skin = {
      layer: SPECIAL.glow,
      tile: 1,
      tint: rng.pick([
        [1, 0.62, 0.25],
        [0.35, 0.6, 1],
        [0.9, 0.92, 1],
      ] as const),
    };
    for (const turn of [0, 1, 2, 3] as Turn[]) {
      const f = new Face(solids.out, roof, turn, 0.12);
      f.panel(glow, { u0: 0, u1: f.length, v0: y + 0.35, v1: y + 0.55 });
    }
  }
  if (tall && luck < 0.75)
    mast(
      solids,
      skins,
      (body.minX + body.maxX) / 2,
      (body.minZ + body.maxZ) / 2,
      y + 4.5,
      plan.landmark ? 24 : 9 + luck * 10,
    );
}
