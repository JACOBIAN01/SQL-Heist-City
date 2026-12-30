/** The first samples (a second's worth) are believed at once: nobody has seen anything move yet. */
const SETTLING = 20;
/** After that the clock runs at most this much faster or slower than time does. */
const DRIFT = 0.04;
/** Further off than this (ms) it is not drift: the server or this page stood still. */
const LOST_MS = 250;

/**
 * Estimates the server's clock from snapshot ticks so remote players can be
 * drawn at "server time minus a little" (the interpolation delay).
 *
 * Each snapshot gives one sample of (server time − local time). Network delay
 * only ever makes that smaller, so the largest recent sample is the best
 * estimate of the true offset (it is the least-delayed packet).
 *
 * The clock follows that estimate gently. Why: when the best sample grows too old the estimate
 * falls back by as much as the network jitters, and everybody on the street would jump with it.
 */
export class SnapshotClock {
  private readonly samples: number[] = [];
  private seen = 0;
  private offset = 0;
  private lastLocal = 0;

  constructor(private readonly windowSize = 100) {}

  get ready(): boolean {
    return this.seen > 0;
  }

  observe(tick: number, tickRate: number, localNowMs: number): void {
    this.samples.push((tick * 1000) / tickRate - localNowMs);
    if (this.samples.length > this.windowSize) this.samples.shift();
    const off = Math.max(...this.samples) - this.offset;
    const most = Math.max(0, localNowMs - this.lastLocal) * DRIFT;
    this.offset +=
      this.seen++ < SETTLING || Math.abs(off) > LOST_MS
        ? off
        : Math.max(-most, Math.min(most, off));
    this.lastLocal = localNowMs;
  }

  /** Server time (ms) corresponding to a local timestamp. */
  serverTimeAt(localNowMs: number): number {
    return localNowMs + this.offset;
  }
}
