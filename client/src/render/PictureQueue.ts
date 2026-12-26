/** One on the graphics chip and one behind it, so that the chip is never idle. */
const MOST = 2;
/** After this long (ms) the game goes on all the same: it catches up 83 ms of walking, not more. */
const PATIENCE_MS = 80;

/**
 * Counts the pictures the graphics chip has been given and not finished.
 * Why: the browser asks for the next picture whether or not the last ones are done. On a chip that
 * cannot keep up, three to six queue, and each shows what you did 90 ms ago. Two are
 * enough to keep the chip busy, and what you see is then 35 ms old.
 */
export class PictureQueue {
  private waiting = 0;
  private last = -Infinity;

  /** `finished` resolves when the chip is through with all it has been given. */
  constructor(private readonly finished: () => Promise<unknown>) {}

  /** Whether to leave this turn out; the next picture then shows newer input. */
  full(now: number): boolean {
    return this.waiting >= MOST && now - this.last < PATIENCE_MS;
  }

  /** Call when a picture has been handed over. */
  sent(now: number): void {
    this.last = now;
    this.waiting++;
    const done = () => void this.waiting--;
    this.finished().then(done, done);
  }
}
