import { describe, expect, it } from 'vitest';
import { mayReload } from './chipLost';

function memory(): Pick<Storage, 'getItem' | 'setItem'> {
  const items = new Map<string, string>();
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v) };
}

describe('losing the graphics chip', () => {
  it('starts the page afresh once, not round and round', () => {
    const storage = memory();
    expect(mayReload(1_000_000, storage)).toBe(true);
    expect(mayReload(1_010_000, storage)).toBe(false);
    expect(mayReload(1_100_000, storage)).toBe(true);
  });

  it('does not start afresh where it cannot remember having done so', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => undefined,
    };
    expect(mayReload(0, blocked)).toBe(false);
  });
});
