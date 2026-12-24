/**
 * How many pixels are drawn per CSS pixel and side, sharpest first. The effects never change
 * (docs/rules.md: one look for everybody); the upscaler hides most of what is left out.
 */
export const SHARPNESS: readonly number[] = [1.6, 1.34, 1.15, 1, 0.85, 0.7];

/** The player's fixed choices in the settings (Phase 22); "auto" is {@link SharpnessControl}. */
export const QUALITY_PRESETS: Readonly<Record<'low' | 'medium' | 'high', number>> = {
  low: 0.7,
  medium: 1,
  high: 2,
};

/** No screen is drawn at more than this many pixels per CSS pixel. */
export const MAX_PIXEL_RATIO = 2;

/** The share of the screen's pixels to draw, per side, for a sharpness on this screen. */
export function renderScale(sharpness: number, devicePixelRatio: number): number {
  const screen = Math.max(1, Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
  return Math.min(1, sharpness / screen);
}

/** Frames this long on average are too slow (60 fps is 16.7 ms, with a little slack). */
const BUDGET_MS = 18;
/** How long a stretch to average over (ms). Single spikes, a street being built, do not count. */
const WINDOW_MS = 3000;
/** Good windows in a row before it tries to be sharper again, and the most it ever waits. */
const PATIENCE = 4;
const MOST_PATIENCE = 64;

/**
 * Trades sharpness for speed. While frames run long it draws fewer pixels; once they have been
 * quick for a while it tries more again, and waits twice as long each time that was a mistake.
 * Why it has to try: a quick frame waits for the screen, so there is no seeing how much room is left.
 */
export class SharpnessControl {
  private index = 0;
  private sum = 0;
  private count = 0;
  private good = 0;
  private patience = PATIENCE;
  private trying = false;

  constructor(private readonly steps: readonly number[] = SHARPNESS) {}

  get sharpness(): number {
    return this.steps[this.index] as number;
  }

  /** Feed one frame; true when the sharpness changed. */
  push(frameMs: number): boolean {
    this.sum += frameMs;
    this.count++;
    if (this.sum < WINDOW_MS) return false;
    const slow = this.sum / this.count > BUDGET_MS;
    this.sum = this.count = 0;
    if (slow) {
      if (this.trying) this.patience = Math.min(MOST_PATIENCE, this.patience * 2);
      return this.step(1, false);
    }
    this.trying = false;
    if (++this.good < this.patience) return false;
    return this.step(-1, true);
  }

  private step(by: number, trying: boolean): boolean {
    this.good = 0;
    this.trying = trying;
    const to = Math.min(this.steps.length - 1, Math.max(0, this.index + by));
    const changed = to !== this.index;
    this.index = to;
    return changed;
  }
}
