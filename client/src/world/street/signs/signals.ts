import {
  DEFAULT_VEHICLE_SETTINGS,
  SeededRng,
  headingOf,
  turnRight,
  type CityLayout,
} from '@heist/shared';
import type { StreetProp } from '../planStreet';
import { nameCell, plateCell, type Plate, type SignCell } from './signSheet';

const { greenSeconds: GREEN, clearSeconds: CLEAR } = DEFAULT_VEHICLE_SETTINGS.traffic;
/** Green for one direction, a pause, green for the other, a pause (s). */
export const CYCLE = 2 * (GREEN + CLEAR);
/** When its own green ends, and when the pause after it does (s into its cycle). */
export const GREEN_ENDS = GREEN;
export const AMBER_ENDS = GREEN + CLEAR;

/** From the edge of the road to a signal's post (m). */
const FROM_ROAD = 0.65;

/** What makes one post differ from the next of its kind. */
export interface SignFace {
  /** Seconds this signal is ahead of the match clock. */
  readonly phase: number;
  /** What its plate shows. */
  readonly cell: SignCell;
}

/** The lamp that is lit. Green for people on foot lasts as long as for the cars beside them. */
export type SignalLamp = 'red' | 'amber' | 'green';

/**
 * Seconds a signal is ahead, for the junction (i, j) and the way it lets go: the rule of `signalAt`
 * in shared, which the server's cars obey, turned into one number.
 */
export const phaseOf = (i: number, j: number, vertical: boolean): number =>
  ((i * 3 + j * 5) * 1.7 + (vertical ? 0 : CYCLE / 2)) % CYCLE;

export function lampAt(matchSeconds: number, phase: number): SignalLamp {
  const t = (((matchSeconds + phase) % CYCLE) + CYCLE) % CYCLE;
  return t < GREEN_ENDS ? 'green' : t < AMBER_ENDS ? 'amber' : 'red';
}

/** A signal on the far right corner for each of the four ways into every junction (59.2). */
export function planSignals(city: CityLayout): StreetProp[] {
  const out: StreetProp[] = [];
  const off = city.settings.streetWidth / 2 + FROM_ROAD;
  city.streetLinesX.forEach((x, i) =>
    city.streetLinesZ.forEach((z, j) => {
      for (const vertical of [true, false])
        for (const dir of [1, -1] as const) {
          const v = headingOf({ vertical, line: 0, dir });
          const r = turnRight(v);
          out.push({
            kind: 'signal',
            x: x + (v.x + r.x) * off,
            z: z + (v.z + r.z) * off,
            turn: Math.atan2(-v.x, -v.z),
            // It is named after the street you are about to cross.
            face: { phase: phaseOf(i, j, vertical), cell: nameCell(!vertical, vertical ? j : i) },
          });
        }
    }),
  );
  return out;
}

/** Which side of a block the bus stops at (as `sidesOf` in planStreet counts them), if it does. */
export const busStopSide = (block: { readonly ix: number; readonly iz: number }) =>
  (block.ix + 2 * block.iz) % 3 === 0 ? (block.ix + block.iz) % 4 : undefined;

/** Along a side (m): clear of lamps, meters and poles, and one beside the bus shelter. */
const SIGNS_AT = [16.3, 22.8, 35.8] as const;
const STOP_AT = 23.4;

const COMMON: readonly Plate[] = ['parking', 'noParking', 'limit', 'parking'];

/** Signs on posts along the kerbs: how long you may park, how fast you may go, what comes next. */
export function planSigns(city: CityLayout): StreetProp[] {
  const rng = new SeededRng(`city-signs:${city.settings.seed}`);
  const h = city.hospital.building;
  return city.blocks.flatMap((block) => {
    const { outer: o } = block;
    const nearHospital =
      h.minX < o.maxX + 70 && h.maxX > o.minX - 70 && h.minZ < o.maxZ + 70 && h.maxZ > o.minZ - 70;
    const sides = [
      { x: o.minX, z: o.maxZ, ax: 1, az: 0, turn: 0 },
      { x: o.maxX, z: o.maxZ, ax: 0, az: -1, turn: Math.PI / 2 },
      { x: o.maxX, z: o.minZ, ax: -1, az: 0, turn: Math.PI },
      { x: o.minX, z: o.minZ, ax: 0, az: 1, turn: -Math.PI / 2 },
    ];
    return sides.map(({ x, z, ax, az, turn }, k) => {
      const stop = busStopSide(block) === k;
      const plate: Plate = stop
        ? 'busStop'
        : nearHospital && k === 0
          ? 'hospital'
          : rng.bool(0.15)
            ? 'school'
            : rng.pick(COMMON);
      const along = stop ? STOP_AT : rng.pick(SIGNS_AT);
      return {
        kind: 'sign' as const,
        x: x + ax * along - Math.sin(turn) * 0.5,
        z: z + az * along - Math.cos(turn) * 0.5,
        // It faces the cars that come along its side of the road.
        turn: turn + Math.PI / 2,
        face: { phase: 0, cell: plateCell(plate) },
      };
    });
  });
}
