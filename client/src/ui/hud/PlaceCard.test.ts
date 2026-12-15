import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaceCard, PlaceWatch } from './PlaceCard';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const here = { district: 'Old Town', street: 'Join Street' };

describe('PlaceWatch (51.1)', () => {
  it('names a place once it has held, not while you pass through', () => {
    const watch = new PlaceWatch(0.8, 10);
    expect(watch.update(here, 0.5)).toBeUndefined();
    expect(watch.update(here, 0.5)).toEqual(here);
    expect(watch.update(here, 1)).toBeUndefined(); // already named
  });

  it('names a new district at once, a new street only after a gap', () => {
    const watch = new PlaceWatch(0, 10);
    watch.update(here, 0);
    expect(watch.update({ ...here, street: 'Index Street' }, 1)).toBeUndefined();
    const docks = { district: 'The Docks', street: 'Index Street' };
    expect(watch.update(docks, 1)).toEqual(docks);
    expect(watch.update({ ...docks, street: 'Mint Avenue' }, 11)).toEqual({
      ...docks,
      street: 'Mint Avenue',
    });
  });

  it('says nothing outside the city', () => {
    expect(new PlaceWatch(0).update(undefined, 5)).toBeUndefined();
  });
});

describe('PlaceCard (51.1, 51.2)', () => {
  it('shows a name and a line, then goes', () => {
    const card = new PlaceCard();
    card.show('Old Town', 'Join Street');
    expect(card.root.hidden).toBe(false);
    expect(card.root.textContent).toBe('Old TownJoin Street');
    card.show('Kestrel GT');
    expect(card.root.querySelector('span')?.hidden).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(card.root.hidden).toBe(true);
  });
});
