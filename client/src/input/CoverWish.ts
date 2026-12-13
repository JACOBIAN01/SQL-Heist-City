/** How long (in samples, 60 a second) one press keeps looking for a wall to take cover at. */
const TRY_SAMPLES = 20;

/**
 * One press takes cover, the next leaves it (42.2). The shared movement step wants to know on every
 * command whether the player wants cover; this remembers it between presses.
 */
export class CoverWish {
  private left = 0;
  private wanted = false;

  press(): void {
    this.wanted = !this.wanted;
    this.left = TRY_SAMPLES;
  }

  /** Asked once per command; `inCover` is whether the body has cover right now. */
  sample(inCover: boolean): boolean {
    if (!this.wanted) return false;
    if (inCover) this.left = 0;
    else if (this.left-- <= 0) this.wanted = false; // no wall in reach, or cover was left
    return this.wanted;
  }
}
