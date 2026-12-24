import type { Rect, Rng } from '@heist/shared';
import type { Turn } from '../plan';
import { SPECIAL, type Skin } from './CityGeometry';
import { Face } from './Face';
import type { Solids } from './Solids';
import { around, shrink } from './Solids';
import type { Skins } from './surfaces';

interface Spot {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

/**
 * Finds places for things on a roof, so that none stands in another.
 * Why: a water tank through an air conditioner is the first thing you see from a tower or a hill.
 */
class Places {
  private readonly taken: Spot[] = [];
  constructor(
    private readonly roof: Rect,
    private readonly rng: Rng,
  ) {}

  /** A free circle of radius `r`, or undefined when a few tries find none. */
  find(r: number): Spot | undefined {
    const at = shrink(this.roof, r + 0.5);
    let found: Spot | undefined;
    // Always the same number of throws: what comes later must not shift.
    for (let i = 0; i < 6; i++) {
      const x = at.minX + this.rng.next() * (at.maxX - at.minX);
      const z = at.minZ + this.rng.next() * (at.maxZ - at.minZ);
      if (found || at.maxX < at.minX || at.maxZ < at.minZ) continue;
      if (this.taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r)) continue;
      found = { x, z, r };
    }
    if (found) this.taken.push(found);
    return found;
  }
}

/** What stands on the roof of a house. */
export function buildRoof(
  solids: Solids,
  skins: Skins,
  roof: Rect,
  y: number,
  /** Old houses have water tanks; new ones machines. */
  old: boolean,
  rng: Rng,
  fine: boolean,
): void {
  const felt = rng.bool(0.6);
  solids.flat(felt ? skins.skin('felt', [1, 1, 1], 0.4) : skins.skin('gravel'), roof, y);
  const places = new Places(roof, rng);
  const wide = Math.min(roof.maxX - roof.minX, roof.maxZ - roof.minZ);
  const wall = skins.skin(
    'stucco',
    rng.pick([
      [0.6, 0.57, 0.5],
      [0.4, 0.38, 0.36],
    ] as const),
  );
  const steel = skins.skin('metal', [0.5, 0.51, 0.51]);
  const zinc = skins.skin('metal', [0.72, 0.73, 0.73]);
  const dark = skins.skin('stucco', [0.06, 0.06, 0.065]);

  if (wide > 7) stairHouse(solids, wall, steel, dark, places.find(1.9), y, rng.int(0, 3) as Turn);
  const tank = rng.bool(old ? 0.55 : 0.1);
  const at = places.find(1.7);
  if (tank && at && wide > 8) waterTank(solids, skins, at, y, rng.next(), fine);
  const machines = old ? rng.int(1, 3) : rng.int(3, 6);
  for (let i = 0; i < machines; i++)
    cooler(solids, zinc, skins.skin('shutter', [0.4, 0.4, 0.4]), dark, places.find(1.1), y, fine);
  if (!fine) return;
  for (let i = 0; i < 5; i++) {
    const spot = places.find(0.25);
    const tall = 0.5 + rng.next() * 0.9;
    if (!spot) continue;
    solids.tube(steel, spot.x, spot.z, 0.08, 0.08, y, y + tall, 8);
    // A hat against the rain.
    if (tall > 0.9)
      solids.tube(steel, spot.x, spot.z, 0.16, 0.02, y + tall + 0.04, y + tall + 0.16, 8);
  }
  const mast = places.find(0.4);
  if (mast && rng.bool(0.6)) aerial(solids, steel, mast, y);
  const dish = places.find(0.5);
  if (dish && rng.bool(0.5)) {
    solids.tube(steel, dish.x, dish.z, 0.03, 0.03, y, y + 0.8, 6);
    solids.tube(zinc, dish.x, dish.z, 0.05, 0.42, y + 0.75, y + 0.95, 12);
  }
}

function stairHouse(
  solids: Solids,
  wall: Skin,
  steel: Skin,
  dark: Skin,
  spot: Spot | undefined,
  y: number,
  turn: Turn,
): void {
  if (!spot) return;
  const r = around(spot.x, spot.z, 2.6, 2.9);
  solids.box(wall, r, y, y + 2.5, dark);
  solids.box(steel, shrink(r, -0.12), y + 2.5, y + 2.6);
  const f = new Face(solids.out, r, turn);
  const m = f.length / 2;
  f.box(steel, { u0: m - 0.5, u1: m + 0.5, v0: y, v1: y + 2.1 }, 0, 0.04);
  f.box(dark, { u0: m + 0.32, u1: m + 0.4, v0: y + 1, v1: y + 1.06 }, 0.04, 0.1);
}

/** Planks held by iron hoops, on legs, under a pointed roof. */
function waterTank(
  solids: Solids,
  skins: Skins,
  { x, z }: Spot,
  y: number,
  own: number,
  fine: boolean,
): void {
  const shade = 0.75 + own * 0.35;
  const planks = skins.skin('planks', [Math.min(1, shade), shade * 0.92, shade * 0.86], 0.6);
  const iron = skins.skin('stucco', [0.05, 0.05, 0.055]);
  const [legs, r, tall] = [2 + own, 1.35, 2.5];
  for (const [dx, dz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const)
    solids.block(iron, x + dx * 0.85, z + dz * 0.85, 0.14, 0.14, y, y + legs);
  solids.block(iron, x, z, 2.1, 0.14, y + legs * 0.5, y + legs * 0.5 + 0.12);
  solids.block(iron, x, z, 0.14, 2.1, y + legs * 0.5, y + legs * 0.5 + 0.12);
  solids.block(planks, x, z, 2.5, 2.5, y + legs, y + legs + 0.12);
  const foot = y + legs + 0.12;
  solids.tube(planks, x, z, r, r * 0.95, foot, foot + tall, fine ? 20 : 8, false);
  solids.tube(iron, x, z, r + 0.14, 0.02, foot + tall - 0.03, foot + tall + 0.95, fine ? 20 : 8);
  if (!fine) return;
  for (let i = 0; i < 6; i++) {
    const v = foot + 0.15 + i * i * 0.075;
    const at = r * (1 - ((v - foot) / tall) * 0.05) + 0.012;
    solids.tube(iron, x, z, at, at, v, v + 0.04, 20, false);
  }
  solids.block(iron, x + 0.3, z + 0.3, 0.12, 0.12, y, foot);
}

function cooler(
  solids: Solids,
  zinc: Skin,
  grille: Skin,
  dark: Skin,
  spot: Spot | undefined,
  y: number,
  fine: boolean,
): void {
  if (!spot) return;
  const { x, z } = spot;
  const r = around(x, z, 1.7, 1.15);
  solids.box(zinc, r, y + 0.18, y + 1.15);
  if (!fine) return;
  solids.block(dark, x - 0.6, z, 0.12, 1.1, y, y + 0.18);
  solids.block(dark, x + 0.6, z, 0.12, 1.1, y, y + 0.18);
  for (const turn of [0, 2] as const) {
    const f = new Face(solids.out, r, turn, 0.01);
    f.panel(grille, { u0: 0.12, u1: f.length - 0.12, v0: y + 0.3, v1: y + 1.05 });
  }
  solids.tube(dark, x, z, 0.46, 0.46, y + 1.15, y + 1.24, 14);
  // A pipe to the wall of the roof below it.
  solids.block(zinc, x + 1.0, z, 0.36, 0.1, y + 0.35, y + 0.45);
}

/** A television aerial. */
function aerial(solids: Solids, steel: Skin, { x, z }: Spot, y: number): void {
  solids.block(steel, x, z, 0.05, 0.05, y, y + 2.6);
  solids.block(steel, x, z, 1.3, 0.03, y + 2.45, y + 2.48);
  for (let i = 0; i < 6; i++)
    solids.block(steel, x - 0.55 + i * 0.22, z, 0.018, 0.7 - i * 0.07, y + 2.45, y + 2.47);
}

/** A mast on a tower, with lights for aeroplanes. */
export function mast(solids: Solids, skins: Skins, x: number, z: number, y: number, tall: number) {
  const steel = skins.skin('metal', [0.6, 0.61, 0.62]);
  solids.tube(steel, x, z, 0.55, 0.22, y, y + tall * 0.5, 8);
  solids.tube(steel, x, z, 0.2, 0.06, y + tall * 0.5, y + tall, 6);
  const red: Skin = { layer: SPECIAL.glow, tile: 1, tint: [1, 0.04, 0.02] };
  solids.block(red, x, z, 0.5, 0.5, y + tall, y + tall + 0.5);
  solids.block(red, x, z, 0.9, 0.9, y + tall * 0.5, y + tall * 0.5 + 0.35);
}
