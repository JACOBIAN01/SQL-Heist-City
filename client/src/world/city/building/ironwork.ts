import type { Skin } from './CityGeometry';
import type { Area, Face } from './Face';
import { BOARD_FOOT, type Advert } from './house';

const ALL = ['front', 'back', 'left', 'right', 'top', 'bottom'] as const;
const UPRIGHT = ['front', 'left', 'right', 'back'] as const;
const RAIL = 0.95;

/** A railing round three sides of a platform: rails, and bars every `every` metres. */
export function railing(
  f: Face,
  iron: Skin,
  { u0, u1, v0 }: Pick<Area, 'u0' | 'u1' | 'v0'>,
  deep: number,
  every = 0.14,
): void {
  const bar = 0.018;
  for (const v of [v0 + 0.08, v0 + RAIL]) {
    const thick = v > v0 + 0.5 ? 0.05 : 0.03;
    f.box(iron, { u0, u1, v0: v, v1: v + thick }, deep - 0.04, deep, ALL);
    for (const u of [u0, u1 - 0.04])
      f.box(iron, { u0: u, u1: u + 0.04, v0: v, v1: v + thick }, 0, deep, ALL);
  }
  const count = Math.round((u1 - u0) / every);
  for (let i = 0; i <= count; i++) {
    const u = u0 + ((u1 - u0 - bar) * i) / count;
    f.box(iron, { u0: u, u1: u + bar, v0, v1: v0 + RAIL }, deep - 0.03, deep - 0.012, UPRIGHT);
  }
  const side = Math.round(deep / every);
  for (let i = 1; i < side; i++)
    for (const u of [u0 + 0.01, u1 - 0.03]) {
      const n = (deep * i) / side;
      f.box(iron, { u0: u, u1: u + bar, v0, v1: v0 + RAIL }, n, n + bar, UPRIGHT);
    }
}

const ESCAPE = { wide: 3.4, deep: 1.05 } as const;
export const ESCAPE_WIDTH = ESCAPE.wide;

/**
 * A fire escape: a platform of iron slats at every floor, railings, and a flight between each two,
 * with the last ladder pulled up over the pavement.
 */
export function fireEscape(
  f: Face,
  iron: Skin,
  middle: number,
  storeys: number,
  height: number,
  /** From afar only its platforms are drawn. */
  fine: boolean,
): void {
  const [u0, u1] = [middle - ESCAPE.wide / 2, middle + ESCAPE.wide / 2];
  for (let s = 1; s < storeys; s++) {
    const v = s * height + 0.12;
    f.ledge(u0, u1, ESCAPE.deep, v);
    if (!fine) {
      f.box(iron, { u0, u1, v0: v - 0.05, v1: v }, 0, ESCAPE.deep, ALL);
      f.box(iron, { u0, u1, v0: v + RAIL - 0.04, v1: v + RAIL }, ESCAPE.deep - 0.05, ESCAPE.deep);
      continue;
    }
    // Slats with gaps between them: you see the sky through it from below.
    const slats = 7;
    for (let i = 0; i < slats; i++) {
      const n = (ESCAPE.deep * i) / slats;
      f.box(iron, { u0, u1, v0: v - 0.03, v1: v }, n, n + ESCAPE.deep / slats - 0.045, ALL);
    }
    for (const u of [u0, middle - 0.03, u1 - 0.06])
      f.box(iron, { u0: u, u1: u + 0.06, v0: v - 0.1, v1: v - 0.03 }, 0, ESCAPE.deep, ALL);
    // Struts down to the wall.
    for (const u of [u0 + 0.03, u1 - 0.03])
      f.box(iron, { u0: u - 0.02, u1: u + 0.02, v0: v - 0.6, v1: v - 0.1 }, 0, 0.05, UPRIGHT);
    railing(f, iron, { u0, u1, v0: v }, ESCAPE.deep, 0.17);
    if (s + 1 < storeys) flight(f, iron, u0, u1, v, height, s % 2 === 0);
  }
  if (storeys < 2 || !fine) return;
  // The ladder at the bottom hangs well over anybody's head.
  const v = height + 0.12;
  for (const u of [u1 - 0.75, u1 - 0.33])
    f.box(iron, { u0: u, u1: u + 0.04, v0: v - 0.35, v1: v + 1.5 }, 0.9, 0.94, UPRIGHT);
  for (let i = 0; i < 7; i++)
    f.box(
      iron,
      { u0: u1 - 0.75, u1: u1 - 0.3, v0: v - 0.3 + i * 0.27, v1: v - 0.27 + i * 0.27 },
      0.9,
      0.93,
    );
}

/** One flight of steps between two platforms. */
function flight(
  f: Face,
  iron: Skin,
  u0: number,
  u1: number,
  v: number,
  height: number,
  toRight: boolean,
): void {
  const from = toRight ? u0 + 0.35 : u1 - 0.35;
  const to = toRight ? u1 - 0.75 : u0 + 0.75;
  for (const n of [0.18, 0.62]) {
    f.beam(iron, [from, v + 0.08, n], [to, v + height - 0.05, n], 0.06);
    f.beam(iron, [from, v + 0.85, n], [to, v + height + 0.72, n], 0.03);
  }
  const steps = 11;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const u = from + (to - from) * t;
    const y = v + height * t;
    f.box(iron, { u0: u - 0.11, u1: u + 0.11, v0: y, v1: y + 0.025 }, 0.18, 0.62, ALL);
  }
}

/** The frame and the legs of a billboard on the edge of a roof (its picture is drawn by Adverts). */
export function billboard(
  f: Face,
  iron: Skin,
  { middle, width }: Advert,
  roof: number,
  fine: boolean,
): void {
  const [u0, u1] = [middle - width / 2, middle + width / 2];
  const v0 = roof + BOARD_FOOT;
  const v1 = v0 + width / 2;
  f.box(iron, { u0: u0 - 0.12, u1: u1 + 0.12, v0: v0 - 0.12, v1: v1 + 0.12 }, -1.2, -1.02, ALL);
  const legs = 4;
  for (let i = 0; i < legs; i++) {
    const u = u0 + 0.5 + ((width - 1) * i) / (legs - 1);
    f.box(iron, { u0: u - 0.07, u1: u + 0.07, v0: roof, v1: v1 - 0.3 }, -1.36, -1.2, UPRIGHT);
    if (fine) f.box(iron, { u0: u - 0.05, u1: u + 0.05, v0: roof, v1: roof + 0.1 }, -3, -1.3, ALL);
  }
  if (!fine) return;
  // A walkway for whoever changes the picture, and lamps on arms.
  f.box(iron, { u0, u1, v0: v0 - 0.3, v1: v0 - 0.24 }, -1, -0.4, ALL);
  for (let i = 0; i < 3; i++) {
    const u = u0 + (width * (i + 0.5)) / 3;
    f.box(iron, { u0: u - 0.03, u1: u + 0.03, v0: v0 - 0.3, v1: v0 - 0.26 }, -0.5, 0.35, ALL);
    f.box(iron, { u0: u - 0.22, u1: u + 0.22, v0: v0 - 0.3, v1: v0 - 0.16 }, 0.25, 0.45, ALL);
  }
}
