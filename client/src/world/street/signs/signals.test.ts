import { describe, expect, it } from 'vitest';
import { DEFAULT_VEHICLE_SETTINGS, mapById, signalAt } from '@heist/shared';
import { CYCLE, lampAt, phaseOf, planSignals, planSigns } from './signals';
import { AVENUES, STREETS } from './signSheet';

const city = mapById('city')?.city;
if (!city) throw new Error('no city');

describe('signals', () => {
  it('are green exactly when the server lets cars go that way', () => {
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 6; j++)
        for (let t = 0.05; t < 3 * CYCLE; t += 0.37) {
          const turn = signalAt(t, i, j, DEFAULT_VEHICLE_SETTINGS.traffic);
          expect(lampAt(t, phaseOf(i, j, true)) === 'green').toBe(turn === 'vertical');
          expect(lampAt(t, phaseOf(i, j, false)) === 'green').toBe(turn === 'horizontal');
        }
  });

  it('go from green through amber to red', () => {
    const seen: string[] = [];
    for (let t = 0; t < CYCLE; t += 0.1) {
      const lamp = lampAt(t, 0);
      if (seen.at(-1) !== lamp) seen.push(lamp);
    }
    expect(seen).toEqual(['green', 'amber', 'red']);
  });

  it('stand on the pavement, beyond the junction and to the right, facing who drives up', () => {
    const half = city.settings.streetWidth / 2;
    const all = planSignals(city);
    expect(all).toHaveLength(city.streetLinesX.length * city.streetLinesZ.length * 4);
    for (const s of all) {
      const facing = { x: Math.sin(s.turn), z: Math.cos(s.turn) };
      const near = (lines: readonly number[], at: number) =>
        lines.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a));
      const dx = s.x - near(city.streetLinesX, s.x);
      const dz = s.z - near(city.streetLinesZ, s.z);
      expect(Math.min(Math.abs(dx), Math.abs(dz))).toBeGreaterThan(half);
      // Beyond: the driver goes against the way it faces. Right of south is west.
      expect(dx * -facing.x + dz * -facing.z).toBeGreaterThan(0);
      const right = { x: facing.z, z: -facing.x };
      expect(dx * right.x + dz * right.z).toBeGreaterThan(0);
    }
  });

  it('has a name for every street, and signs on every block', () => {
    expect(AVENUES.length).toBeGreaterThanOrEqual(city.streetLinesX.length);
    expect(STREETS.length).toBeGreaterThanOrEqual(city.streetLinesZ.length);
    expect(planSigns(city).length).toBe(city.blocks.length * 4);
  });
});
