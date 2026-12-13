import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackgroundLoads } from './BackgroundLoads';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
afterEach(() => vi.restoreAllMocks());

describe('BackgroundLoads', () => {
  it('waits for the game to be playable, then loads one at a time in order', async () => {
    const order: string[] = [];
    let release = (): void => {};
    const loads = new BackgroundLoads(async () => {});
    loads.add('cars', () => {
      order.push('cars');
      return new Promise((resolve) => (release = resolve));
    });
    loads.add('furniture', async () => void order.push('furniture'));
    await settle();
    expect(order).toEqual([]);
    loads.start();
    await settle();
    expect(order).toEqual(['cars']);
    release();
    await settle();
    expect(order).toEqual(['cars', 'furniture']);
    expect(loads.pending).toBe(0);
  });

  it('tries a dropped download again, and after three goes on without it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const loads = new BackgroundLoads(async () => {});
    let tries = 0;
    loads.add('flaky', async () => {
      if (++tries < 2) throw new Error('offline');
    });
    const broken = vi.fn(async () => {
      throw new Error('gone');
    });
    loads.add('broken', broken);
    const last = vi.fn(async () => {});
    loads.add('last', last);
    loads.start();
    await settle();
    expect(tries).toBe(2);
    expect(broken).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(last).toHaveBeenCalledTimes(1);
  });
});
