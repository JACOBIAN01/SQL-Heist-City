import { describe, expect, it } from 'vitest';
import { pixelPlan, SHARPNESS, SharpnessControl } from './quality';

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

  it('makes the finished picture smaller too when it has to be quick', () => {
    expect(pixelPlan(1, 2)).toEqual({ output: 1.25, scale: 0.8 });
  });
});

describe('SharpnessControl', () => {
  it('stays as sharp as it can be at 60 fps and through single spikes', () => {
    const c = new SharpnessControl();
    for (let i = 0; i < 3000; i++) expect(c.push(i % 100 === 0 ? 80 : 16.6)).toBe(false);
    expect(at(c)).toBe(0);
  });

  it('steps down once for every slow stretch, and stops at the bottom', () => {
    const c = new SharpnessControl();
    expect(run(c, 24, 6.5)).toBe(2);
    expect(at(c)).toBe(2);
    run(c, 25, 60);
    expect(at(c)).toBe(SHARPNESS.length - 1);
  });

  it('takes two steps at once, and sooner, when frames are far too slow', () => {
    const c = new SharpnessControl();
    expect(run(c, 40, 1.7)).toBe(1);
    expect(at(c)).toBe(2);
  });

  it('does not take a stall for a slow picture', () => {
    const c = new SharpnessControl();
    for (let i = 0; i < 1000; i++) expect(c.push(i % 150 === 0 ? 1200 : 16.6)).toBe(false);
  });

  it('starts the next visit where the last one ended', () => {
    const items = new Map<string, string>();
    const storage = {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => void items.set(k, v),
    };
    run(new SharpnessControl(SHARPNESS, storage), 22, 6.5);
    expect(at(new SharpnessControl(SHARPNESS, storage))).toBe(2);
    items.set('heist:sharpness', 'nonsense');
    expect(at(new SharpnessControl(SHARPNESS, storage))).toBe(0);
  });

  it('gets sharper again once it has been quick for a while', () => {
    const c = new SharpnessControl();
    run(c, 25, 3.1);
    expect(at(c)).toBe(1);
    run(c, 16.6, 6);
    expect(at(c)).toBe(1);
    run(c, 16.6, 10);
    expect(at(c)).toBe(0);
  });

  it('waits longer each time sharper turned out to be too slow', () => {
    const c = new SharpnessControl();
    /** Quick at the second step, slow at the first: how often it changes its mind. */
    let changes = 0;
    for (let t = 0; t < 300_000;) {
      const ms = at(c) === 0 ? 22 : 16;
      t += ms;
      if (c.push(ms)) changes++;
    }
    expect(changes).toBeLessThan(12);
    expect(changes).toBeGreaterThan(3);
  });
});
