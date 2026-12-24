import { SeededRng } from '@heist/shared';
import type { CityGeometry } from './CityGeometry';
import { Face } from './Face';
import { houseTop, type HousePlan } from './house';
import { buildFront, houseSkins } from './houseFront';
import { buildRoof } from './roofs';
import { Solids } from './Solids';
import { HOUSES, isTower, type HouseStyle } from './styles';
import type { Skins } from './surfaces';
import { buildTower } from './towerFront';

/** How deep windows lie in a wall (m). */
const DEEP = 0.2;

/**
 * Builds one house into the geometry of its block. `fine` is what you walk past; without it the
 * same house is drawn with about a tenth of the triangles, for the streets further off.
 * Pattern: Builder — Why: a plan of a few numbers becomes a finished house in one pass, straight
 * into the arrays the graphics card reads.
 */
export function buildHouse(out: CityGeometry, skins: Skins, plan: HousePlan, fine: boolean): void {
  const rng = new SeededRng(plan.seed);
  const solids = new Solids(out);
  if (isTower(plan.style)) return buildTower(solids, skins, plan, rng, fine);
  const style: HouseStyle = HOUSES[plan.style];
  const own = houseSkins(style, skins, rng);
  const deep = plan.outset ? 0 : DEEP;
  for (const side of plan.sides) {
    const f = new Face(out, plan.rect, side.turn, plan.outset ?? 0);
    // Every side has dice of its own: one more window here must not change the other sides.
    buildFront({ f, plan, side, style, skins: own, fine, deep }, rng.fork(`side-${side.turn}`));
  }
  if (plan.roof)
    buildRoof(solids, skins, plan.rect, houseTop(plan), !style.office, rng.fork('roof'), fine);
}
