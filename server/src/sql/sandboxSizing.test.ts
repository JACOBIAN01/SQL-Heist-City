import { describe, expect, it } from 'vitest';
import { sandboxSizingFromEnv } from './sandboxSizing';

describe('sandboxSizingFromEnv', () => {
  it('keeps the defaults when nothing is set', () => {
    expect(sandboxSizingFromEnv({})).toEqual({});
    expect(sandboxSizingFromEnv({ SANDBOX_PROCESSES: ' ' })).toEqual({});
  });

  it('reads the slots and spares per pool', () => {
    expect(sandboxSizingFromEnv({ SANDBOX_PROCESSES: '2', SANDBOX_SPARES: '0' })).toEqual({
      size: 2,
      spares: 0,
    });
  });

  it.each([
    [{ SANDBOX_PROCESSES: '0' }, /SANDBOX_PROCESSES/],
    [{ SANDBOX_PROCESSES: '1.5' }, /SANDBOX_PROCESSES/],
    [{ SANDBOX_PROCESSES: 'four' }, /SANDBOX_PROCESSES/],
    [{ SANDBOX_SPARES: '-1' }, /SANDBOX_SPARES/],
    [{ SANDBOX_SPARES: '99' }, /SANDBOX_SPARES/],
  ])('refuses %j at start', (env, message) => {
    expect(() => sandboxSizingFromEnv(env)).toThrow(message);
  });
});

describe('a challenge stack with sandboxSizing', () => {
  it('starts a pool of exactly that many slots', async () => {
    const { buildChallengeStack } = await import('../composition');
    const { openDatabase } = await import('../db/database');
    const stack = buildChallengeStack(openDatabase({ path: ':memory:' }), {
      sandboxSizing: { size: 1, spares: 0 },
    });
    try {
      expect(stack.sandboxStats()?.slots).toBe(1);
    } finally {
      await stack.close();
    }
  });
});
