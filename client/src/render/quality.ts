import { MAX_PIXEL_RATIO } from './viewport';

/**
 * How many pixels are drawn per CSS pixel and side, sharpest first. The effects never change
 * (docs/rules.md: one look for everybody).
 * Why it stops at 1.15: below that the picture goes soft and next to nothing gets faster, because
 * most of a frame costs the same however few pixels it has (docs/performance.md).
 */
export const SHARPNESS: readonly number[] = [2, 1.6, 1.34, 1.15];
/** Where a laptop nobody has played on yet begins. */
export const FIRST_SHARPNESS = 1.6;

/** Without the effects there is no upscaler and often no graphics chip either: there pixels are what costs. */
export const PLAIN_SHARPNESS: readonly number[] = [1.6, 1.34, 1.15, 1, 0.85, 0.7];

/** The player's fixed choices in the settings (Phase 22); "auto" is {@link SharpnessControl}. */
export const QUALITY_PRESETS: Readonly<Record<'low' | 'medium' | 'high', number>> = {
  low: 1,
  medium: 1.34,
  high: 2,
};

/** The finished picture has this many times the pixels, per side, that the scene is drawn with. */
const UPSCALE = 1.25;
/** And never fewer than this per CSS pixel: a sharp screen shows every one that is missing. */
const LEAST_OUTPUT = 1.6;

export interface PixelPlan {
  /** Pixels of the finished picture per CSS pixel. */
  readonly output: number;
  /** The share of those the scene is drawn with, per side; the upscaler makes the rest. */
  readonly scale: number;
}

/**
 * How many pixels to work with for a sharpness on this screen. Why the finished picture shrinks
 * too: upscaling and glow cost the same however few pixels the scene has, on a laptop with a
 * sharp screen as much as the scene itself.
 */
export function pixelPlan(sharpness: number, devicePixelRatio: number): PixelPlan {
  const screen = Math.max(1, Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
  const output = Math.min(screen, Math.max(LEAST_OUTPUT, sharpness * UPSCALE));
  return { output, scale: Math.min(1, sharpness / output) };
}

/**
 * Frames this long on average are too slow: under 53 a second, sharpness gives way to speed.
 * Why so strict: a screen shows a frame that comes late for twice as long as the others, and a
 * game that does this now and then feels worse than one with a few dots less.
 */
const BUDGET_MS = 19;
/** Only this quick is there room to try a sharper picture (60 fps is 16.7 ms, with a little slack). */
const ROOM_MS = 17.5;
/** How long a stretch to average over (ms). Single spikes, a street being built, do not count. */
const WINDOW_MS = 3000;
/** Frames this long are far too slow: two steps at once, after half the time. */
const FAR_OFF_MS = 33;
/** A frame this long (ms) is a stall, or a page that was out of sight; it says nothing of the picture. */
const STALL_MS = 250;
/** This many stalls in a row is a machine that really is that slow, so they count. */
const STALLS_IN_A_ROW = 5;
/** Good windows in a row before it tries to be sharper again, and the most it ever waits. */
const PATIENCE = 4;
const MOST_PATIENCE = 64;
/** A convenience of this browser, like the mute button. */
const KEPT_AS = 'heist:sharpness';

/**
 * Trades sharpness for speed. While frames run long it draws fewer pixels; once they have been
 * quick for a while it tries more again, and waits twice as long each time that was a mistake.
 * Why it has to try: a quick frame waits for the screen, so there is no seeing how much room is left.
 * It is kept from visit to visit: a laptop that found its sharpness starts the next match with it.
 */
export class SharpnessControl {
  private index: number;
  private sum = 0;
  private count = 0;
  private stalls = 0;
  private good = 0;
  private patience = PATIENCE;
  private trying = false;

  constructor(
    private readonly steps: readonly number[] = SHARPNESS,
    private readonly kept?: Pick<Storage, 'getItem' | 'setItem'>,
  ) {
    const known = steps.indexOf(Number(this.read()));
    this.index = known >= 0 ? known : Math.max(0, steps.indexOf(FIRST_SHARPNESS));
  }

  get sharpness(): number {
    return this.steps[this.index] as number;
  }

  /** Feed one frame; true when the sharpness changed. */
  push(frameMs: number): boolean {
    this.stalls = frameMs > STALL_MS ? this.stalls + 1 : 0;
    if (this.stalls > 0 && this.stalls < STALLS_IN_A_ROW) return false;
    this.sum += frameMs;
    this.count++;
    const mean = this.sum / this.count;
    const farOff = mean > FAR_OFF_MS;
    if (this.sum < (farOff ? WINDOW_MS / 2 : WINDOW_MS)) return false;
    this.sum = this.count = 0;
    if (mean > BUDGET_MS) {
      if (this.trying) this.patience = Math.min(MOST_PATIENCE, this.patience * 2);
      return this.step(farOff ? 2 : 1, false);
    }
    this.trying = false;
    if (mean > ROOM_MS) return false;
    if (++this.good < this.patience) return false;
    return this.step(-1, true);
  }

  private step(by: number, trying: boolean): boolean {
    this.good = 0;
    this.trying = trying;
    const to = Math.min(this.steps.length - 1, Math.max(0, this.index + by));
    const changed = to !== this.index;
    this.index = to;
    if (changed) this.write();
    return changed;
  }

  private read(): string | null {
    try {
      return this.kept?.getItem(KEPT_AS) ?? null;
    } catch {
      return null;
    }
  }

  private write(): void {
    try {
      this.kept?.setItem(KEPT_AS, String(this.sharpness));
    } catch {
      // Storage blocked: it is found again next time.
    }
  }
}
