import { describe, expect, it, vi } from 'vitest';
import { CodeRunnerUnavailable } from './CodeRunner';
import { FakeCodeRunner } from './FakeCodeRunner';
import { WatchedCodeRunner } from './WatchedCodeRunner';

const request = { language: 'python', code: 'print(1)', inputs: [''] } as const;

describe('WatchedCodeRunner (52.3)', () => {
  it('starts out of play and comes into play once the runner answers', async () => {
    const watched = new WatchedCodeRunner(new FakeCodeRunner());
    expect(watched.available).toBe(false);
    expect(await watched.start()).toBe(true);
    expect(watched.available).toBe(true);
    watched.stop();
  });

  it('goes out of play when a run finds the runner down, and back when it answers again', async () => {
    const fake = new FakeCodeRunner();
    const warn = vi.fn();
    const watched = new WatchedCodeRunner(fake, { warn });
    await watched.probe();
    fake.down = true;
    await expect(watched.run(request)).rejects.toThrow(CodeRunnerUnavailable);
    expect(watched.available).toBe(false);
    fake.down = false;
    await watched.run(request);
    expect(watched.available).toBe(true);
    expect(warn.mock.calls.map((c) => c[0])).toEqual([
      'code runner is up: coding questions are back in play',
      'code runner is down: coding questions are out of play',
      'code runner is up: coding questions are back in play',
    ]);
  });

  it('checks again on a timer', async () => {
    vi.useFakeTimers();
    try {
      const fake = new FakeCodeRunner();
      fake.down = true;
      const watched = new WatchedCodeRunner(fake);
      await watched.start(1000);
      expect(watched.available).toBe(false);
      fake.down = false;
      await vi.advanceTimersByTimeAsync(1000);
      expect(watched.available).toBe(true);
      watched.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
