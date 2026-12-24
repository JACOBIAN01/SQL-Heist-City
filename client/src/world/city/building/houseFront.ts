import type { Rng } from '@heist/shared';
import { SPECIAL, type Room, type Skin } from './CityGeometry';
import type { Area, Face } from './Face';
import { PARAPET, type HousePlan, type HouseSide } from './house';
import { billboard, ESCAPE_WIDTH, fireEscape, railing } from './ironwork';
import type { Coat, HouseStyle } from './styles';
import type { Skins } from './surfaces';

/** The surfaces of one house, chosen once for all its sides. */
export interface HouseSkins {
  readonly wall: Skin;
  readonly base: Skin;
  readonly trim: Skin;
  readonly frame: Skin;
  readonly iron: Skin;
  readonly shutter: Skin;
  readonly cooler: Skin;
  readonly crown: Skin;
  readonly plinth: Skin;
}

const paint = (skins: Skins, coat: Coat, rng: Rng): Skin =>
  skins.skin(coat.surface, rng.pick(coat.tints));

export function houseSkins(style: HouseStyle, skins: Skins, rng: Rng): HouseSkins {
  const wall = paint(skins, rng.pick(style.walls), rng);
  const base = style.base ? paint(skins, rng.pick(style.base), rng) : wall;
  const trim = paint(skins, style.trim, rng);
  const frame = skins.skin('stucco', rng.pick(style.frames));
  const dark = rng.pick([
    [0.05, 0.1, 0.075],
    [0.1, 0.06, 0.04],
    [0.55, 0.5, 0.42],
    [0.06, 0.065, 0.07],
  ] as const);
  return {
    wall,
    base,
    trim,
    frame,
    iron: skins.skin('stucco', [0.035, 0.037, 0.04]),
    shutter: skins.skin('shutter', rng.pick(style.frames)),
    cooler: skins.skin('metal', [0.75, 0.74, 0.7]),
    crown: style.crown === 'bracket' ? skins.skin('stucco', dark) : trim,
    plinth: skins.skin('granite'),
  };
}

/** Everything a front is built from. */
interface Job {
  readonly f: Face;
  readonly plan: HousePlan;
  readonly side: HouseSide;
  readonly style: HouseStyle;
  readonly skins: HouseSkins;
  /** Built to be seen from the pavement; else a stand-in that looks the same from afar. */
  readonly fine: boolean;
  /** How deep windows lie in the wall (m). */
  readonly deep: number;
}

interface Opening extends Area {
  readonly room: Room;
  /** A number of its own, 0 … 1, for what hangs on this window. */
  readonly luck: number;
}

/** Glass stands this far in front of the wall when a house is only a stand-in. */
const AFAR = 0.06;
const overlaps = (a: number, b: number, c: { from: number; to: number }) => a < c.to && b > c.from;

/**
 * One side of a house: walls with windows cut into them, bands, a cornice, and what people hung on
 * it. The dice are rolled in the same order near and far, so both look alike.
 */
export function buildFront(job: Job, rng: Rng): void {
  const { f, plan, side, style, skins, fine } = job;
  const { storeys, storeyHeight: h } = plan;
  if (side.hiddenStoreys >= storeys) return;
  const top = storeys * h;
  const count = Math.max(1, Math.round((f.length - 0.8) / style.bay));
  const width = (f.length - 0.8) / count;
  const middle = (bay: number) => 0.4 + (bay + 0.5) * width;
  // In an alley only some bays have windows, and small ones.
  const has = Array.from({ length: count }, () => {
    const dice = rng.bool(0.6);
    return side.street || (dice && !side.mural);
  });
  const escapeBay = rng.int(0, count - 1);
  const escapes =
    rng.bool(side.street ? style.fireEscape : style.fireEscape * 0.7) &&
    storeys >= 3 &&
    side.hiddenStoreys === 0 &&
    !side.mural &&
    f.length > ESCAPE_WIDTH + 2;
  const escapeAt = Math.min(
    f.length - ESCAPE_WIDTH / 2 - 0.3,
    Math.max(ESCAPE_WIDTH / 2 + 0.3, middle(escapeBay)),
  );
  const balconyBays = Array.from({ length: count }, () => rng.bool(style.balconies));

  const all: Opening[] = [];
  for (let s = side.hiddenStoreys; s < storeys; s++) {
    const floor = s * h;
    const holes: Opening[] = [];
    if (s > 0 || !side.street)
      for (let bay = 0; bay < count; bay++) {
        const room: Room = {
          middle: middle(bay),
          floor: floor + 0.12,
          width,
          own: rng.next(),
          taste: rng.next(),
          office: style.office,
        };
        const luck = rng.next();
        if (!has[bay] || (s === 0 && luck < 0.5)) continue;
        for (const at of windowsOf(style, middle(bay), side.street))
          holes.push({ ...at, v0: floor + at.v0, v1: floor + at.v1, room, luck });
      }
    if (s === 0 && side.street) groundFloor(job, rng, count, width);
    else if (fine)
      f.wall(
        s === 0 ? skins.base : skins.wall,
        { u0: 0, u1: f.length, v0: floor, v1: floor + h },
        holes,
        s === 0 ? 0.62 : 1,
      );
    all.push(...holes);
  }
  if (!fine) {
    const from = Math.max(side.street ? 1 : 0, side.hiddenStoreys) * h;
    f.panel(skins.wall, { u0: 0, u1: f.length, v0: from, v1: top });
  }
  for (const hole of all) window(job, hole);

  bands(job, top);
  crown(job, top);
  if (fine && side.hiddenStoreys === 0 && f.length > 6) {
    const u = f.length - 0.2;
    f.box(skins.iron, { u0: u, u1: u + 0.09, v0: 0.1, v1: top }, 0.02, 0.11);
  }
  if (side.board) billboard(f, skins.iron, side.board, top, fine);
  if (escapes) fireEscape(f, skins.iron, escapeAt, storeys, h, fine);
  else if (side.street && style.balconies > 0)
    for (let bay = 0; bay < count; bay++) {
      if (!balconyBays[bay]) continue;
      for (let s = Math.max(1, side.hiddenStoreys); s < storeys; s++)
        balcony(job, middle(bay), Math.min(width - 0.3, style.window.width + 1.1), s * h);
    }
}

/** Where the windows of one bay are, from its middle. */
function windowsOf(style: HouseStyle, at: number, street: boolean): Area[] {
  const w = style.window;
  const width = street ? w.width : Math.min(1.2, w.width);
  const height = street ? w.height : Math.min(1.5, w.height);
  const v0 = street ? w.sill : Math.max(0.9, w.sill);
  const one = (u: number): Area => ({ u0: u - width / 2, u1: u + width / 2, v0, v1: v0 + height });
  if (w.pair === 1 || !street) return [one(at)];
  const apart = width / 2 + 0.14;
  return [one(at - apart), one(at + apart)];
}

/** A window in its hole: frame, bars, glass, sill and lintel, and sometimes a cooler or shutters. */
function window({ f, side, style, skins, fine, deep }: Job, hole: Opening): void {
  const { u0, u1, v0, v1, room, luck } = hole;
  if (!fine) {
    f.pane(SPECIAL.glass, hole, AFAR, room);
    if (side.street)
      f.panel(skins.trim, { u0: u0 - 0.08, u1: u1 + 0.08, v0: v1, v1: v1 + 0.2 }, AFAR);
    return;
  }
  const n = -deep;
  if (deep > 0) f.reveal(skins.wall, hole, deep);
  f.pane(SPECIAL.glass, hole, n + 0.01, room);
  const bar = 0.055;
  const front = n + 0.06;
  const rim = (a: Area, sides: Parameters<Face['box']>[4]) =>
    f.box(skins.frame, a, n, front, sides);
  rim({ u0, u1, v0: v1 - bar, v1 }, ['front', 'bottom']);
  rim({ u0, u1, v0, v1: v0 + bar }, ['front', 'top']);
  rim({ u0, u1: u0 + bar, v0, v1 }, ['front', 'right']);
  rim({ u0: u1 - bar, u1, v0, v1 }, ['front', 'left']);
  const { across, up } = style.window;
  const thin = up * across > 4 ? 0.03 : 0.045;
  for (let i = 1; i < across; i++) {
    const u = u0 + ((u1 - u0) * i) / across;
    f.box(skins.frame, { u0: u - thin / 2, u1: u + thin / 2, v0, v1 }, n, front - 0.01, [
      'front',
      'left',
      'right',
    ]);
  }
  for (let i = 1; i < up; i++) {
    const v = v0 + ((v1 - v0) * i) / up;
    f.box(skins.frame, { u0, u1, v0: v - thin / 2, v1: v + thin / 2 }, n, front, [
      'front',
      'top',
      'bottom',
    ]);
  }
  f.box(skins.trim, { u0: u0 - 0.09, u1: u1 + 0.09, v0: v0 - 0.09, v1: v0 }, -0.02, 0.09);
  if (!side.street) return;
  f.box(skins.trim, { u0: u0 - 0.12, u1: u1 + 0.12, v0: v1, v1: v1 + 0.22 }, 0, 0.035);
  if (style.shutters > 0 && room.own < style.shutters)
    for (const u of [u0 - 0.5, u1 + 0.06])
      f.box(skins.shutter, { u0: u, u1: u + 0.44, v0: v0 - 0.02, v1: v1 + 0.02 }, 0, 0.045);
  if (luck < style.coolers) {
    const m = (u0 + u1) / 2;
    f.box(skins.cooler, { u0: m - 0.32, u1: m + 0.32, v0: v0 + 0.02, v1: v0 + 0.42 }, n, 0.34);
    f.panel(
      skins.shutter,
      { u0: m - 0.27, u1: m + 0.27, v0: v0 + 0.07, v1: v0 + 0.37 },
      0.342,
      0.6,
      0.6,
    );
  }
}

/** What stands behind the shops: a base with a door, roll-up gates and windows where no shop is. */
function groundFloor(job: Job, rng: Rng, count: number, width: number): void {
  const { f, plan, side, style, skins, fine, deep } = job;
  const h = plan.storeyHeight;
  const taken = [...side.shops, ...(side.gap ? [side.gap] : [])];
  const holes: Area[] = [];
  const after: (() => void)[] = [];
  if (side.gap) holes.push({ u0: side.gap.from, u1: side.gap.to, v0: 0, v1: side.gap.height });
  const doorBay = Math.floor(count / 2);
  let door = false;
  for (let i = 0; i < count; i++) {
    // From the middle outwards, so that the door is as near to it as the shops allow.
    const bay = doorBay + (i % 2 ? (i + 1) / 2 : -i / 2);
    const at = 0.4 + (((bay + count) % count) + 0.5) * width;
    const dice = rng.next();
    const room: Room = {
      middle: at,
      floor: 0.12,
      width,
      own: rng.next(),
      taste: rng.next(),
      office: true,
    };
    const free = (half: number) => !taken.some((t) => overlaps(at - half, at + half, t));
    if (!door && !side.gap && free(0.8)) {
      door = true;
      const hole = { u0: at - 0.65, u1: at + 0.65, v0: 0, v1: 2.6 };
      holes.push(hole);
      after.push(() => entrance(job, hole, room));
    } else if (dice < style.gates && width > 3 && free(1.5)) {
      const hole = { u0: at - 1.35, u1: at + 1.35, v0: 0, v1: 2.55 };
      holes.push(hole);
      after.push(() => {
        f.panel(skins.shutter, hole, fine ? -0.12 : AFAR, 0.7);
        if (fine) f.reveal(skins.base, hole, 0.12);
      });
    } else {
      const half = Math.min(style.window.width, width - 0.6) / 2;
      if (!free(half + 0.15)) continue;
      const hole = { u0: at - half, u1: at + half, v0: 0.85, v1: 2.45 };
      holes.push(hole);
      after.push(() => window({ ...job, deep }, { ...hole, room, luck: 1 }));
    }
  }
  const area = { u0: 0, u1: f.length, v0: 0, v1: h };
  if (fine)
    f.wall(
      skins.base,
      area,
      [...holes].sort((a, b) => a.u0 - b.u0),
      0.62,
    );
  else
    f.wall(
      skins.base,
      area,
      holes.filter((o) => o.v0 === 0 && o.u0 === side.gap?.from),
      0.62,
    );
  for (const build of after) build();
  // A plinth of granite, open where doors are.
  if (!fine) return;
  let from = 0;
  const open = holes.filter((o) => o.v0 === 0).sort((a, b) => a.u0 - b.u0);
  for (const o of [...open, { u0: f.length, u1: 0 }]) {
    if (o.u0 > from)
      f.box(skins.plinth, { u0: from, u1: o.u0, v0: 0, v1: 0.42 }, 0, 0.05, [
        'front',
        'left',
        'right',
        'top',
      ]);
    from = o.u1;
  }
}

/** The door of a house: panelled, with glass over it, a step, and a frame of stone. */
function entrance({ f, skins, fine }: Job, hole: Area, room: Room): void {
  const { u0, u1, v1 } = hole;
  const n = fine ? -0.28 : AFAR;
  const m = (u0 + u1) / 2;
  const leaf = { u0, u1, v0: 0, v1: 2.1 };
  f.panel(skins.frame, leaf, n, 0.7);
  f.pane(SPECIAL.glass, { u0: u0 + 0.06, u1: u1 - 0.06, v0: 2.18, v1: v1 - 0.06 }, n + 0.01, room);
  if (!fine) return;
  f.reveal(skins.base, hole, 0.28);
  f.panel(skins.frame, { u0, u1, v0: 2.1, v1 }, n);
  for (const u of [u0 + 0.12, m + 0.06]) {
    const w = m - u0 - 0.18;
    f.pane(SPECIAL.glass, { u0: u, u1: u + w, v0: 1.05, v1: 1.95 }, n + 0.02, room);
    f.box(skins.frame, { u0: u, u1: u + w, v0: 0.2, v1: 0.9 }, n, n + 0.025);
  }
  f.box(skins.frame, { u0: m - 0.02, u1: m + 0.02, v0: 0, v1: 2.1 }, n, n + 0.05);
  f.box(skins.cooler, { u0: m - 0.1, u1: m - 0.07, v0: 0.95, v1: 1.25 }, n, n + 0.08);
  f.box(skins.trim, { u0: u0 - 0.24, u1: u0, v0: 0, v1 }, 0, 0.09);
  f.box(skins.trim, { u0: u1, u1: u1 + 0.24, v0: 0, v1 }, 0, 0.09);
  f.box(skins.trim, { u0: u0 - 0.34, u1: u1 + 0.34, v0: v1, v1: v1 + 0.24 }, 0, 0.2);
  f.box(skins.plinth, { u0: u0 - 0.1, u1: u1 + 0.1, v0: 0, v1: 0.12 }, n, 0.3);
}

/** A slab with a railing before one window. */
function balcony({ f, skins, fine }: Job, at: number, width: number, floor: number): void {
  const [u0, u1] = [at - width / 2, at + width / 2];
  f.box(skins.trim, { u0, u1, v0: floor - 0.1, v1: floor + 0.06 }, 0, 0.95);
  f.ledge(u0, u1, 0.95, floor);
  if (fine) railing(f, skins.iron, { u0, u1, v0: floor + 0.06 }, 0.92, 0.12);
  else f.box(skins.iron, { u0, u1, v0: floor + 0.95, v1: floor + 1.02 }, 0.86, 0.92);
}

function bands({ f, plan, side, style, skins, fine }: Job, top: number): void {
  const h = plan.storeyHeight;
  const from = Math.max(1, side.hiddenStoreys);
  if (side.street) {
    // The ground floor ends in a band: it covers the seam between two kinds of wall.
    if (side.hiddenStoreys === 0)
      f.box(skins.trim, { u0: 0, u1: f.length, v0: h - 0.16, v1: h + 0.12 }, 0, 0.14);
    if (style.bands)
      for (let s = from + 1; s < plan.storeys; s++)
        f.box(skins.trim, { u0: 0, u1: f.length, v0: s * h - 0.1, v1: s * h + 0.08 }, 0, 0.07);
  }
  if (!style.corners || !side.street) return;
  const v0 = side.hiddenStoreys * h;
  if (!fine) return;
  // Corner stones, one long, one short.
  for (let v = v0, i = 0; v < top - 0.2; v += 0.5, i++) {
    const w = i % 2 ? 0.55 : 0.36;
    for (const u of [0, f.length - w])
      f.box(skins.trim, { u0: u, u1: u + w, v0: v + 0.02, v1: v + 0.48 }, 0, 0.045);
  }
}

/** The wall goes on above the roof; toward the street it ends in a cornice. */
function crown({ f, side, style, skins, fine }: Job, top: number): void {
  const wide = { u0: 0, u1: f.length };
  const edge = top + PARAPET;
  f.panel(skins.wall, { ...wide, v0: top, v1: edge });
  f.box(skins.wall, { ...wide, v0: top, v1: edge }, -0.3, 0, ['back']);
  const cap = (out: number, thick: number) =>
    f.box(skins.crown, { ...wide, v0: edge - 0.02, v1: edge + thick }, -0.36, out, [
      'front',
      'back',
      'left',
      'right',
      'top',
      'bottom',
    ]);
  if (!side.street || style.crown === 'metal') return cap(0.06, 0.1);
  if (style.crown === 'plain') {
    f.box(skins.trim, { ...wide, v0: top - 0.05, v1: top + 0.2 }, 0, 0.12);
    f.ledge(0, f.length, 0.2, edge);
    return cap(0.2, 0.14);
  }
  const out = style.crown === 'stone' ? 0.62 : 0.52;
  f.box(skins.crown, { ...wide, v0: top - 0.12, v1: top + 0.08 }, 0, 0.12);
  f.box(skins.crown, { ...wide, v0: edge - 0.3, v1: edge - 0.02 }, 0, out - 0.14);
  cap(out, 0.12);
  f.ledge(0, f.length, out, edge);
  if (!fine) return;
  // Small stone teeth, or tall brackets of painted wood.
  const stone = style.crown === 'stone';
  const count = Math.max(2, Math.round(f.length / (stone ? 0.42 : 0.95)));
  const w = stone ? 0.09 : 0.07;
  for (let i = 0; i < count; i++) {
    const u = ((i + 0.5) / count) * f.length;
    const at = { u0: u - w, u1: u + w };
    const under = ['front', 'left', 'right', 'bottom'] as const;
    f.box(skins.crown, { ...at, v0: edge - (stone ? 0.5 : 0.62), v1: edge - 0.28 }, 0, 0.32, under);
    if (!stone) f.box(skins.crown, { ...at, v0: top + 0.1, v1: edge - 0.6 }, 0, 0.16, under);
  }
}
