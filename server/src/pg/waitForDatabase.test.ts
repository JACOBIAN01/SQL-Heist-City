import { describe, expect, it } from 'vitest';
import { waitForDatabase } from './waitForDatabase';

function clock() {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => void (t += ms) };
}

function failing(times: number, code?: string) {
  let calls = 0;
  return {
    calls: () => calls,
    query: async () => {
      calls++;
      if (calls <= times)
        throw Object.assign(new Error(code ? `pg ${code}` : 'connect ECONNREFUSED'), { code });
      return [];
    },
  };
}

describe('waitForDatabase', () => {
  it('returns at once when the database answers', async () => {
    const db = failing(0);
    await waitForDatabase(db, clock());
    expect(db.calls()).toBe(1);
  });

  it('retries with growing waits until the database is up', async () => {
    const db = failing(3);
    const c = clock();
    const retries: number[] = [];
    await waitForDatabase(db, { ...c, onRetry: (n) => retries.push(n) });
    expect(db.calls()).toBe(4);
    expect(retries).toEqual([1, 2, 3]);
    expect(c.now()).toBe(500 + 1_000 + 2_000);
  });

  it('gives up with the last error after the timeout', async () => {
    const db = failing(Infinity);
    const c = clock();
    await expect(waitForDatabase(db, { ...c, timeoutMs: 10_000 })).rejects.toThrow('ECONNREFUSED');
    expect(c.now()).toBeLessThanOrEqual(10_000);
  });

  it('fails at once on a wrong password', async () => {
    const db = failing(Infinity, '28P01');
    await expect(waitForDatabase(db, clock())).rejects.toThrow('28P01');
    expect(db.calls()).toBe(1);
  });
});
