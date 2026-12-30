import { describe, expect, it } from 'vitest';
import { SnapshotClock } from './SnapshotClock';

describe('SnapshotClock', () => {
  it('maps local time to server time using the least-delayed snapshot', () => {
    const clock = new SnapshotClock();
    expect(clock.ready).toBe(false);
    // 20 Hz: tick n = n*50 ms. Snapshots arrive 40–90 ms after they were made.
    clock.observe(1, 20, 1000 + 50 + 40);
    clock.observe(2, 20, 1000 + 100 + 90);
    clock.observe(3, 20, 1000 + 150 + 45);
    expect(clock.ready).toBe(true);
    // Best sample is the 40 ms one: server time = local − 1000 − 40.
    expect(clock.serverTimeAt(1090)).toBe(50);
    expect(clock.serverTimeAt(1190)).toBe(150);
  });

  it('forgets old samples so drift is followed', () => {
    const clock = new SnapshotClock(2);
    clock.observe(0, 20, 0); // offset 0
    clock.observe(1, 20, 100); // −50
    clock.observe(2, 20, 200); // −100
    expect(clock.serverTimeAt(300)).toBe(300 - 50);
  });

  it('never jumps when the best sample grows old, and still gets there', () => {
    const clock = new SnapshotClock(10);
    // One lucky packet, then thirty milliseconds of delay for good.
    let least = Infinity;
    let most = 0;
    let before: number | undefined;
    for (let tick = 0; tick < 200; tick++) {
      const at = tick * 50 + (tick === 25 ? 0 : 30);
      clock.observe(tick, 20, at);
      const now = clock.serverTimeAt(tick * 50 + 40);
      if (before !== undefined && tick > 25) {
        least = Math.min(least, now - before);
        most = Math.max(most, now - before);
      }
      before = now;
    }
    // Fifty milliseconds a tick, give or take the few the clock may gain or lose.
    expect(least).toBeGreaterThan(46);
    expect(most).toBeLessThan(54);
    expect(clock.serverTimeAt(10_000)).toBeCloseTo(10_000 - 30, 3);
  });

  it('starts over at once after a long stop', () => {
    const clock = new SnapshotClock(5);
    for (let tick = 0; tick < 40; tick++) clock.observe(tick, 20, tick * 50);
    for (let tick = 40; tick < 45; tick++) clock.observe(tick, 20, tick * 50 + 2000);
    expect(clock.serverTimeAt(5000)).toBe(3000);
  });
});
