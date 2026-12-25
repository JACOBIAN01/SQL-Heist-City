/** What drawing one view costs, ms. */
export interface FrameCost {
  readonly p50: number;
  readonly p95: number;
  /** Of the median frame, how long the page itself was busy. */
  readonly cpu: number;
}

/**
 * Draws a view many times over, each frame waited for until the graphics chip is done with it, so
 * the screen's own rhythm (60 a second) does not hide what a frame costs.
 */
export async function timeFrames(
  draw: () => void,
  finished: () => Promise<unknown>,
  frames = 60,
  clock: () => number = () => performance.now(),
): Promise<FrameCost> {
  const whole: number[] = [];
  const busy: number[] = [];
  for (let i = 0; i < frames; i++) {
    const start = clock();
    draw();
    busy.push(clock() - start);
    await finished();
    whole.push(clock() - start);
  }
  const at = (list: number[], share: number) =>
    Number(([...list].sort((a, b) => a - b)[Math.floor(list.length * share)] ?? 0).toFixed(1));
  return { p50: at(whole, 0.5), p95: at(whole, 0.95), cpu: at(busy, 0.5) };
}
