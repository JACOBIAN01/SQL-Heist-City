import type { Rect, Rng } from '@heist/shared';
import { turnNormal, type Turn } from '../plan';
import { sideOf } from './Face';
import type { Advert, HouseSide } from './house';

/** What the adverts of the city are for. Nothing here is real, and all of it is SQL. */
export const POSTERS = [
  { title: 'NULL COLA', line: 'zero of everything', look: 'can' },
  { title: 'INNER JOIN', line: 'the gym that gets both sides', look: 'weight' },
  { title: 'SELECT * FROM coffee', line: 'Bean & Query, open early', look: 'cup' },
  { title: 'DROP TABLE!', line: 'furniture sale, everything must go', look: 'table' },
  { title: 'GROUP BY BUS', line: 'City Transit, every 8 minutes', look: 'bus' },
  { title: 'HAVING lunch?', line: 'COUNT(*) your slices at Distinct Pizza', look: 'pizza' },
  { title: 'ORDER BY night', line: 'late kitchen, delivery until four', look: 'moon' },
  { title: 'HEIST FM 108.3', line: 'the city that never commits', look: 'radio' },
] as const;

/** Chance of a billboard on a roof, and of an advert painted on a side wall. */
const CHANCES: Readonly<Record<string, { board: number; mural: number }>> = {
  downtown: { board: 0.5, mural: 0.7 },
  'old-town': { board: 0.22, mural: 0.9 },
  docks: { board: 0.35, mural: 0.9 },
  market: { board: 0.5, mural: 0.9 },
  heights: { board: 0.3, mural: 0.7 },
};
const NONE = { board: 0, mural: 0 };
/** Only low houses carry billboards: higher up nobody would read them. */
const HIGHEST = 6;

/** A painted wall wants this much free ground in front of it (m), or nobody ever sees it. */
const IN_SIGHT = 9;

function inSight(r: Rect, turn: Turn, others: readonly Rect[]): boolean {
  const n = turnNormal(turn);
  const ahead = {
    minX: n.x > 0 ? r.maxX : r.minX - (n.x < 0 ? IN_SIGHT : 0),
    maxX: n.x < 0 ? r.minX : r.maxX + (n.x > 0 ? IN_SIGHT : 0),
    minZ: n.z > 0 ? r.maxZ : r.minZ - (n.z < 0 ? IN_SIGHT : 0),
    maxZ: n.z < 0 ? r.minZ : r.maxZ + (n.z > 0 ? IN_SIGHT : 0),
  };
  return !others.some(
    (o) => o.minX < ahead.maxX && o.maxX > ahead.minX && o.minZ < ahead.maxZ && o.maxZ > ahead.minZ,
  );
}

/** Gives some sides of a house an advert: at most one on its roof and one on a wall. */
export function withAdverts(
  sides: readonly HouseSide[],
  rect: Rect,
  storeys: number,
  district: string,
  others: readonly Rect[],
  rng: Rng,
): HouseSide[] {
  const chance = CHANCES[district] ?? NONE;
  const [wantsBoard, wantsMural] = [rng.bool(chance.board), rng.bool(chance.mural)];
  const posters = rng.shuffle(POSTERS.map((_, i) => i));
  const [boardAt, muralAt] = [rng.int(0, 3), rng.int(0, 3)];
  const advert = (side: HouseSide, widest: number, poster = 0): Advert => {
    const { length } = sideOf(rect, side.turn);
    return { middle: length / 2, width: Math.min(widest, length - 2), poster };
  };
  const first = (from: number, fits: (s: HouseSide) => boolean): HouseSide | undefined =>
    [0, 1, 2, 3]
      .map((k) => sides[(from + k) % sides.length])
      .find((s): s is HouseSide => s !== undefined && fits(s));
  const long = (s: HouseSide) => sideOf(rect, s.turn).length >= 9;
  const board =
    wantsBoard && storeys <= HIGHEST ? first(boardAt, (s) => s.street && long(s)) : undefined;
  const mural =
    wantsMural && storeys >= 3 && storeys <= HIGHEST
      ? first(
          muralAt,
          (s) => !s.street && s.hiddenStoreys === 0 && long(s) && inSight(rect, s.turn, others),
        )
      : undefined;
  return sides.map((s) => ({
    ...s,
    ...(s === board ? { board: advert(s, 10, posters[0]) } : {}),
    ...(s === mural ? { mural: advert(s, 12, posters[1]) } : {}),
  }));
}
