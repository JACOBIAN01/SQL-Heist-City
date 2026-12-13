import { describe, expect, it } from 'vitest';
import { JoinPause } from './JoinPause';

describe('JoinPause (47.4)', () => {
  it('draws every frame on a computer that keeps up, and always once in the match', () => {
    const p = new JoinPause();
    expect(p.draws(true, 16, 16)).toBe(true);
    expect(p.draws(true, 120, 104)).toBe(true);
    expect(p.draws(false, 5000, 4880)).toBe(true);
  });

  it('rests as long as a slow frame took while joining, then draws again', () => {
    const p = new JoinPause();
    expect(p.draws(true, 5000, 5000)).toBe(false);
    expect(p.draws(true, 5016, 16)).toBe(false);
    expect(p.draws(true, 9990, 16)).toBe(false);
    expect(p.draws(true, 10_001, 16)).toBe(true);
    expect(p.draws(true, 15_001, 5000)).toBe(false);
    expect(p.draws(false, 15_016, 15)).toBe(true);
  });
});
