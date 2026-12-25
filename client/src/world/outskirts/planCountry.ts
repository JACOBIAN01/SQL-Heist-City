import { SeededRng, type CityLayout } from '@heist/shared';
import { treeLook, type StreetProp } from '../street/planStreet';
import { landHeight, surfaceAt } from './terrain';
import { onTheWay } from './onTheWay';

/** Trees a side, lamps this far apart (m) along the highway, and the gap (m) trees leave round a road. */
const TREES = 1500;
const LAMP_STEP = 32;
const CLEAR = 3;

/**
 * Trees on the hills and the grass, lamps along the highway, benches by the sea. They are street
 * props like any other: a car knocks them over, and only what is near is drawn.
 */
export function planCountry(city: CityLayout): readonly StreetProp[] {
  const o = city.outskirts;
  if (!o) return [];
  const rng = new SeededRng(`country:${city.settings.seed}`);
  const out: StreetProp[] = [];
  const edge = o.road - o.roadWidth / 2 - 1;
  const half = city.settings.streetWidth / 2 + 2;
  const atStreet = (t: number) => city.streetLinesX.some((l) => Math.abs(l - t) < half);
  const inTheWay = (x: number, z: number) => o.ground.ramps.some((r) => onTheWay(r, x, z));
  for (let t = -edge + 8; t < edge; t += LAMP_STEP) {
    if (atStreet(t)) continue;
    // Standing on the grass inside the ring, the arm out over the road.
    for (const [x, z, turn] of [
      [t, edge, 0],
      [t, -edge, Math.PI],
      [edge, t, Math.PI / 2],
      [-edge, t, -Math.PI / 2],
    ] as const)
      if (!inTheWay(x, z)) out.push({ kind: 'lamp', x, z, turn, y: 0 });
  }
  for (let x = -edge; x < edge; x += 18)
    if (x < o.pier.minX - 3 || x > o.pier.maxX + 3)
      out.push({ kind: 'bench', x, z: o.sandZ - 1.5, turn: 0, y: 0 });
  const h = o.halfSize + 30;
  for (let i = 0; i < TREES; i++) {
    const x = (rng.next() * 2 - 1) * h;
    const z = -h + rng.next() * (h + o.sandZ - 4);
    const far = Math.max(Math.abs(x), Math.abs(z));
    if (far < city.halfSize + 3 || inTheWay(x, z)) continue;
    const open = [-CLEAR, 0, CLEAR].every((dx) =>
      [-CLEAR, 0, CLEAR].every((dz) => surfaceAt(city, o, x + dx, z + dz) === 'land'),
    );
    if (!open) continue;
    const y = landHeight(o, x, z) - 0.1;
    // Pines on the heights; below them broad trees and bushes, in groups.
    const grove = Math.sin(x * 0.045 + 1) * Math.sin(z * 0.05 + x * 0.02);
    if (y < 4 && grove < -0.3) continue;
    const kind =
      y > 7 || grove > 0.55 ? 'pine' : rng.bool(0.4) ? 'bush' : rng.bool(0.5) ? 'maple' : 'plane';
    out.push({
      kind,
      x,
      z,
      y,
      ...treeLook(rng, kind === 'bush' ? 0.9 : 0.75, kind === 'bush' ? 2 : 1.35),
    });
  }
  // Palms along the promenade.
  for (let x = -edge + 9; x < edge; x += 18)
    if ((x < o.pier.minX - 3 || x > o.pier.maxX + 3) && !inTheWay(x, o.sandZ - 3))
      out.push({ kind: 'palm', x, z: o.sandZ - 3, y: 0, ...treeLook(rng, 0.85, 1.2) });
  return out;
}
