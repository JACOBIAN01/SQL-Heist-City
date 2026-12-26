import { describe, expect, it } from 'vitest';
import { FIRST_SHARPNESS, pixelPlan, SHARPNESS, SharpnessControl } from './quality';

const run = (c: SharpnessControl, frameMs: number, seconds: number) => {
  let changes = 0;
  for (let t = 0; t < seconds * 1000; t += frameMs) if (c.push(frameMs)) changes++;
  return changes;
};
const at = (c: SharpnessControl) => SHARPNESS.indexOf(c.sharpness);

describe('pixelPlan', () => {
  it('draws a share of a sharp screen’s pixels and never more than there are', () => {
    expect(pixelPlan(1.6, 2)).toEqual({ output: 2, scale: 0.8 });
    expect(pixelPlan(1.34, 1)).toEqual({ output: 1, scale: 1 });
    expect(pixelPlan(2, 3)).toEqual({ output: 2, scale: 1 }); // a 3× screen is drawn as 2×
    expect(pixelPlan(0.7, 0.5)).toEqual({ output: 1, scale: 0.7 });
  });

  it('keeps the finished picture sharp on a sharp screen, however few pixels are drawn', () => {
    expect(pixelPlan(1, 2)).toEqual({ output: 1.6, scale: 0.625 });
    expect(pixelPlan(Math.min(...SHARPNESS), 2).output).toBe(1.6);
  });
});

describe('SharpnessControl', () => {
  it('starts sharp and stays so at any good speed and through single spikes', () => {
    const c = new SharpnessControl();
    expect(c.sharpness).toBe(FIRST_SHARPNESS);
    for (let i = 0; i < 3000; i++) expect(c.push(i % 100 === 0 ? 80 : 18)).toBe(false);
    expect(c.sharpness).toBe(FIRST_SHARPNESS);
  });

  it('steps down once for every slow stretch, and never goes soft', () => {
    const c = new SharpnessControl();
    expect(run(c, 27, 6.5)).toBe(2);
    expect(at(c)).toBe(3);
    run(c, 60, 60);
    expect(c.sharpness).toBe(1.15);
  });

  it('takes two steps at once, and sooner, when frames are far too slow', () => {
    const c = new SharpnessControl();
    expect(run(c, 40, 1.7)).toBe(1);
    expect(at(c)).toBe(3);
  });

  it('does not take a stall for a slow picture', () => {
    const c = new SharpnessControl();
    for (let i = 0; i < 600; i++) expect(c.push(i % 150 === 0 ? 1200 : 16.6)).toBe(false);
  });

  it('still gives way when every frame takes that long', () => {
    const c = new SharpnessControl();
    expect(run(c, 400, 8)).toBeGreaterThan(0);
    expect(c.sharpness).toBe(1.15);
  });

  it('starts the next visit where the last one ended', () => {
    const items = new Map<string, string>();
    const storage = {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => void items.set(k, v),
    };
    run(new SharpnessControl(SHARPNESS, storage), 27, 6.5);
    expect(at(new SharpnessControl(SHARPNESS, storage))).toBe(3);
    // A step there is no more, such as the soft ones before Phase 66, or anything else.
    items.set('heist:sharpness', '0.7');
    expect(new SharpnessControl(SHARPNESS, storage).sharpness).toBe(FIRST_SHARPNESS);
  });

  it('gets sharper again once it has been quick for a while', () => {
    const c = new SharpnessControl();
    run(c, 27, 3.1);
    expect(at(c)).toBe(2);
    run(c, 16.6, 6);
    expect(at(c)).toBe(2);
    run(c, 18.2, 30); // good enough to stay, no room for more
    expect(at(c)).toBe(2);
    run(c, 16.6, 10);
    expect(at(c)).toBe(1);
  });

  it('waits longer each time sharper turned out to be too slow', () => {
    const c = new SharpnessControl();
    /** Quick at one step, slow at the one above: how often it changes its mind. */
    let changes = 0;
    for (let t = 0; t < 300_000;) {
      const ms = at(c) <= 1 ? 27 : 16;
      t += ms;
      if (c.push(ms)) changes++;
    }
    expect(changes).toBeLessThan(12);
    expect(changes).toBeGreaterThan(3);
  });
});
