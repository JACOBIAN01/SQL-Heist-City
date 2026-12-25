import { describe, expect, it } from 'vitest';
import { SeededRng } from '@heist/shared';
import { drawnStoreys, isTower, pickStyle, TOWER_FROM } from './styles';

const many = <T>(f: (rng: SeededRng) => T): T[] =>
  Array.from({ length: 200 }, (_, i) => f(new SeededRng(`s${i}`)));

describe('drawnStoreys', () => {
  it('only adds floors downtown, and most of them near the middle', () => {
    expect(new Set(many((r) => drawnStoreys(4, 'docks', 0, false, r)))).toEqual(new Set([4]));
    const mean = (away: number) =>
      many((r) => drawnStoreys(4, 'downtown', away, false, r)).reduce((a, b) => a + b) / 200;
    expect(mean(0)).toBeGreaterThan(mean(1.5));
    expect(mean(1.5)).toBeGreaterThan(mean(2.5));
    expect(mean(2.5)).toBeGreaterThan(4);
  });

  it('never makes a house lower than the wall the server has', () => {
    for (const n of many((r) => drawnStoreys(7, 'downtown', 1, false, r)))
      expect(n).toBeGreaterThanOrEqual(7);
  });

  it('makes the landmark downtown the tallest of all', () => {
    const top = drawnStoreys(12, 'downtown', 0, true, new SeededRng('x'));
    expect(Math.max(...many((r) => drawnStoreys(7, 'downtown', 0, false, r)))).toBeLessThan(top);
  });
});

describe('pickStyle', () => {
  it('builds towers when a building is tall, and houses of its district when it is not', () => {
    expect(many((r) => pickStyle('market', TOWER_FROM, r)).every(isTower)).toBe(true);
    const market = new Set(many((r) => pickStyle('market', 3, r)));
    expect([...market].some(isTower)).toBe(false);
    expect(market.has('stucco')).toBe(true);
    expect(market.has('shed')).toBe(false);
  });
});
