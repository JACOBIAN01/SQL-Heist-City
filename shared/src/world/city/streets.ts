import type { CityLayout } from './CityLayout';
import { districtAtPoint } from './districts';

/**
 * Street names (Phase 51.1): north–south streets are avenues, east–west ones are streets, named
 * in order from the west and the north. A city with more streets than names reuses them with a
 * number. Defaults only, like the districts: what the city is called is data, not code.
 */
export const DEFAULT_STREET_NAMES = {
  northSouth: [
    'Harbour Avenue',
    'Ledger Avenue',
    'Mint Avenue',
    'Granite Avenue',
    'Union Avenue',
    'Exchange Avenue',
    'Foundry Avenue',
    'Beacon Avenue',
    'Cobalt Avenue',
    'Juniper Avenue',
    'Archive Avenue',
    'Sterling Avenue',
  ],
  eastWest: [
    'Select Street',
    'Join Street',
    'Index Street',
    'Commit Street',
    'Schema Street',
    'Cursor Street',
    'Query Street',
    'Column Street',
    'Table Street',
    'Trigger Street',
    'Having Street',
    'Rollback Street',
  ],
} as const;

export interface StreetNames {
  readonly northSouth: readonly string[];
  readonly eastWest: readonly string[];
}

function nameOf(list: readonly string[], index: number): string {
  const name = list[index % list.length] ?? '';
  const round = Math.floor(index / list.length);
  return round === 0 ? name : `${name} ${round + 1}`;
}

/** The street nearest a point: on a crossing, the one you are more nearly on the middle of. */
export function streetAt(
  layout: Pick<CityLayout, 'streetLinesX' | 'streetLinesZ'>,
  x: number,
  z: number,
  names: StreetNames = DEFAULT_STREET_NAMES,
): string {
  let best = { d: Infinity, name: '' };
  layout.streetLinesX.forEach((lx, i) => {
    const d = Math.abs(x - lx);
    if (d < best.d) best = { d, name: nameOf(names.northSouth, i) };
  });
  layout.streetLinesZ.forEach((lz, i) => {
    const d = Math.abs(z - lz);
    if (d < best.d) best = { d, name: nameOf(names.eastWest, i) };
  });
  return best.name;
}

/** Where a point is, as the place card names it; undefined outside the city's streets. */
export function placeAt(
  layout: Pick<CityLayout, 'halfSize' | 'streetLinesX' | 'streetLinesZ' | 'blocks' | 'districts'>,
  x: number,
  z: number,
  names: StreetNames = DEFAULT_STREET_NAMES,
): { readonly district: string; readonly street: string } | undefined {
  if (Math.abs(x) > layout.halfSize || Math.abs(z) > layout.halfSize) return undefined;
  const id = districtAtPoint(layout.blocks, x, z);
  const district = layout.districts.find((d) => d.id === id)?.name;
  if (!district) return undefined;
  return { district, street: streetAt(layout, x, z, names) };
}
