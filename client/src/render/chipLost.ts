import type { WebGPURenderer } from 'three/webgpu';

/** When the page last started afresh for this reason (ms). */
const KEY = 'heist:chip-lost';
/** Twice within this time and starting afresh is no cure: say so instead of going round for ever. */
const AGAIN_MS = 60_000;

/**
 * Whether to start the page afresh now that the graphics chip is gone.
 * Exported for tests.
 */
export function mayReload(now: number, storage: Pick<Storage, 'getItem' | 'setItem'>): boolean {
  try {
    const last = Number(storage.getItem(KEY) ?? -Infinity);
    if (now - last < AGAIN_MS) return false;
    storage.setItem(KEY, String(now));
    return true;
  } catch {
    return false; // Storage blocked: no telling whether it helps.
  }
}

/**
 * A browser can lose the graphics chip (a new driver, waking up, another program crashing it), and
 * every texture and shader with it; the last picture would stay on the screen for good.
 * Why start afresh: the server keeps the seat and the browser the half-written answer, so
 * the player is back in seconds, and it is one way to load everything instead of two.
 */
export function recoverFromChipLoss(
  renderer: Pick<WebGPURenderer, 'onDeviceLost'>,
  tell: () => void,
): void {
  const stop = renderer.onDeviceLost.bind(renderer);
  renderer.onDeviceLost = (info) => {
    stop(info);
    if (mayReload(Date.now(), sessionStorage)) location.reload();
    else tell();
  };
}
