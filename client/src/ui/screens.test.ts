import { describe, expect, it, vi } from 'vitest';
import { Screens } from './screens';

describe('Screens', () => {
  it('shows one at a time and gives the mouse back only where it is needed', () => {
    const free = vi.fn();
    const shown = vi.fn();
    const squad = { hidden: true };
    const review = { hidden: true };
    const payout = { hidden: false };
    const s = new Screens(free)
      .add('squad', squad, { shown })
      .add('review', review, { mouse: false })
      .also(payout);
    s.toggle('squad');
    expect([squad.hidden, review.hidden]).toEqual([false, true]);
    expect(free).toHaveBeenCalledTimes(1);
    expect(shown).toHaveBeenCalledTimes(1);
    s.toggle('review');
    expect([squad.hidden, review.hidden]).toEqual([true, false]);
    expect(free).toHaveBeenCalledTimes(1);
    s.toggle('review');
    expect(review.hidden).toBe(true);
    s.toggle('squad');
    s.closeAll();
    expect([squad.hidden, payout.hidden]).toEqual([true, true]);
  });

  it('ignores an action that has no screen', () => {
    expect(() => new Screens(vi.fn()).toggle('jump')).not.toThrow();
  });
});
