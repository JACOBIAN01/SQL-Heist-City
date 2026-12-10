import { describe, expect, it, vi } from 'vitest';
import { installGracefulShutdown } from './GracefulShutdown';

function harness(timeoutMs = 1_000) {
  const listeners = new Map<string, () => void>();
  const exit = vi.fn<(code: number) => void>();
  const errors: string[] = [];
  const options = {
    timeoutMs,
    exit,
    on: (signal: NodeJS.Signals, listener: () => void) => listeners.set(signal, listener),
    log: { info: () => {}, error: (message: string) => errors.push(message) },
  };
  return { listeners, exit, errors, options };
}

describe('installGracefulShutdown', () => {
  it('runs the steps in order on SIGTERM, then exits 0', async () => {
    const h = harness();
    const order: string[] = [];
    const { shutdown } = installGracefulShutdown(
      () => [
        { name: 'players', run: () => void order.push('players') },
        { name: 'database', run: async () => void order.push('database') },
      ],
      h.options,
    );
    expect([...h.listeners.keys()]).toEqual(['SIGTERM', 'SIGINT']);
    h.listeners.get('SIGTERM')?.();
    await shutdown('wait for the first run'); // the second call returns the running one
    expect(order).toEqual(['players', 'database']);
    expect(h.exit).toHaveBeenCalledWith(0);
  });

  it('keeps going past a failing step and still exits 0', async () => {
    const h = harness();
    const ran: string[] = [];
    await installGracefulShutdown(
      () => [
        {
          name: 'broken',
          run: () => {
            throw new Error('boom');
          },
        },
        { name: 'after', run: () => void ran.push('after') },
      ],
      h.options,
    ).shutdown('SIGTERM');
    expect(ran).toEqual(['after']);
    expect(h.errors).toContain('shutdown step failed');
    expect(h.exit).toHaveBeenLastCalledWith(0);
  });

  it('exits 1 when the steps outlast the timeout', async () => {
    vi.useFakeTimers();
    try {
      const h = harness(500);
      void installGracefulShutdown(
        () => [{ name: 'stuck', run: () => new Promise<void>(() => {}) }],
        h.options,
      ).shutdown('SIGTERM');
      await vi.advanceTimersByTimeAsync(600);
      expect(h.exit).toHaveBeenCalledWith(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('exits 1 at once on a second signal', () => {
    const h = harness();
    installGracefulShutdown(
      () => [{ name: 'slow', run: () => new Promise<void>(() => {}) }],
      h.options,
    );
    h.listeners.get('SIGTERM')?.();
    h.listeners.get('SIGINT')?.();
    expect(h.exit).toHaveBeenCalledWith(1);
  });
});
