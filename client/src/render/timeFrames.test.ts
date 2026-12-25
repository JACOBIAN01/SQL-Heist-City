import { expect, it } from 'vitest';
import { timeFrames } from './timeFrames';

it('counts the wait for the graphics chip, and the page’s own part of it', async () => {
  let now = 0;
  const cost = await timeFrames(
    () => void (now += 2),
    () => Promise.resolve((now += 8)),
    20,
    () => now,
  );
  expect(cost).toEqual({ p50: 10, p95: 10, cpu: 2 });
});
