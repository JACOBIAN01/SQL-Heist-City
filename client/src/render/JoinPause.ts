/** A frame this long (ms) is the page busy building the scene, not a picture anybody sees move. */
const SLOW = 400;

/**
 * Lets a slow computer join before it draws (Phase 47.4). The first frames compile shaders and can
 * take seconds each without a good graphics card; messages only get a turn between them, so the
 * join used to wait for four such frames. While joining, a slow frame is followed by a rest just as
 * long in which nothing is drawn.
 */
export class JoinPause {
  private until = 0;

  /** Whether to draw this frame; `frameMs` is how long the one before took. */
  draws(joining: boolean, now: number, frameMs: number): boolean {
    if (!joining) return true;
    if (now < this.until) return false;
    if (frameMs < SLOW || this.until > 0) {
      this.until = 0;
      return true;
    }
    this.until = now + frameMs;
    return false;
  }
}
