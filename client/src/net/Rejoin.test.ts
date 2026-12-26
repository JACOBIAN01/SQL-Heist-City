import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answers, isBroken, Rejoin, type RejoinState } from './Rejoin';

beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => vi.useRealTimers());

function memory(): Pick<Storage, 'getItem' | 'setItem'> {
  const items = new Map<string, string>();
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v) };
}

function setup(reachable: () => Promise<boolean>, storage = memory(), random = () => 0) {
  const states: RejoinState[] = [];
  const reload = vi.fn();
  const make = () =>
    new Rejoin({ reachable, reload, show: (s) => states.push(s), storage, random });
  return { states, reload, make };
}

describe('isBroken', () => {
  it('tells a broken connection from being turned away', () => {
    for (const code of [undefined, 1001, 1005, 1006, 1011, 1012, 1013, 4002])
      expect(isBroken(code), String(code)).toBe(true);
    // Left, bad data, full, round under way, somewhere else, sign in, removed by the teacher.
    for (const code of [1000, 1002, 1008, 4000, 4001, 4003, 4004, 4005, 4006, 4009])
      expect(isBroken(code), String(code)).toBe(false);
  });
});

describe('Rejoin', () => {
  it('waits for the server, counts down, and starts the page afresh once', async () => {
    let up = false;
    const { states, reload, make } = setup(() => Promise.resolve(up));
    const rejoin = make();
    void rejoin.start();
    void rejoin.start(); // the socket's error and close both come
    await vi.advanceTimersByTimeAsync(10_000);
    expect(states).toEqual([{ kind: 'waiting' }]);
    up = true;
    await vi.advanceTimersByTimeAsync(5000);
    expect(states[1]).toEqual({ kind: 'countdown', seconds: 3 });
    await vi.advanceTimersByTimeAsync(3000);
    expect(states.slice(1).map((s) => (s.kind === 'countdown' ? s.seconds : s.kind))).toEqual([
      3, 2, 1,
    ]);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('spreads a class out, so they do not all come back in the same moment', async () => {
    const { states, make } = setup(
      () => Promise.resolve(true),
      memory(),
      () => 0.99,
    );
    void make().start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(states.at(-1)).toEqual({ kind: 'countdown', seconds: 6 });
  });

  it('counts an error while asking as no answer', async () => {
    const { states, reload, make } = setup(() => Promise.reject(new Error('offline')));
    void make().start();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(states).toEqual([{ kind: 'waiting' }]);
    expect(reload).not.toHaveBeenCalled();
  });

  it('gives up when the server stays away', async () => {
    const { states, make } = setup(() => Promise.resolve(false));
    void make().start();
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    expect(states.at(-1)).toEqual({ kind: 'gaveUp' });
  });

  it('does not go round and round', async () => {
    const { states, reload, make } = setup(() => Promise.resolve(true));
    for (let i = 0; i < 3; i++) {
      void make().start();
      await vi.advanceTimersByTimeAsync(5000);
    }
    expect(reload).toHaveBeenCalledTimes(3);
    void make().start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(states.at(-1)).toEqual({ kind: 'gaveUp' });
    expect(reload).toHaveBeenCalledTimes(3);
    // Much later it is worth trying again.
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    void make().start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(reload).toHaveBeenCalledTimes(4);
  });

  it('does not start afresh where it cannot remember having done so', async () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => undefined,
    };
    const { states, reload, make } = setup(() => Promise.resolve(true), blocked);
    void make().start();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(states).toEqual([{ kind: 'gaveUp' }]);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('answers', () => {
  it('needs a good answer from every address', async () => {
    const reply = (bad: string) =>
      vi.fn((url: string | URL | Request) =>
        Promise.resolve(new Response('', { status: url === bad ? 502 : 200 })),
      );
    expect(await answers(['/lobby', '/'], reply(''))).toBe(true);
    expect(await answers(['/lobby', '/'], reply('/'))).toBe(false);
  });
});
