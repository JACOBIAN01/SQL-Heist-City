import { describe, expect, it, vi } from 'vitest';
import { AimAssist, type AimScene } from './AimAssist';
import { CoverWish } from './CoverWish';

function setup(over: Partial<AimScene> = {}, on = true) {
  const inner = { setStick: vi.fn(), look: vi.fn(), setActionHeld: vi.fn() };
  const scene: AimScene = {
    eye: { x: 0, y: 1.5, z: 0 },
    yaw: 0,
    pitch: 0,
    aiming: true,
    // 10 m ahead (−z), a little to the right.
    targets: () => [{ x: 0.5, y: 1.5, z: -10 }],
    ...over,
  };
  return {
    inner,
    assist: new AimAssist(
      inner,
      () => scene,
      () => on,
    ),
  };
}

describe('AimAssist', () => {
  it('turns slower over somebody and leans toward them with the gun up', () => {
    const { inner, assist } = setup();
    assist.look(0.1, 0);
    assist.update(0.016);
    const [yaw] = inner.look.mock.lastCall as [number, number];
    expect(yaw).toBeGreaterThan(0); // to the right, as the stick would
    assist.look(0.1, 0);
    expect(inner.look).toHaveBeenLastCalledWith(0.05, 0);
  });

  it('never moves the view of somebody who does not touch the stick', () => {
    const { inner, assist } = setup();
    assist.update(0.016);
    expect(inner.look).not.toHaveBeenCalled();
  });

  it('does nothing switched off, or far from everybody', () => {
    for (const { inner, assist } of [
      setup({}, false),
      setup({ targets: () => [{ x: 10, y: 1.5, z: -10 }] }),
    ]) {
      assist.look(0.1, 0);
      assist.update(0.016);
      assist.look(0.1, 0);
      expect(inner.look.mock.calls).toEqual([
        [0.1, 0],
        [0.1, 0],
      ]);
    }
  });
});

describe('CoverWish', () => {
  it('looks for a wall for a moment, keeps cover, and gives it up on the next press', () => {
    const wish = new CoverWish();
    expect(wish.sample(false)).toBe(false);
    wish.press();
    expect(wish.sample(false)).toBe(true);
    for (let i = 0; i < 100; i++) expect(wish.sample(true)).toBe(true);
    wish.press();
    expect(wish.sample(true)).toBe(false);
  });

  it('stops wanting cover when there is none, or when it was left', () => {
    const wish = new CoverWish();
    wish.press();
    for (let i = 0; i < 40; i++) wish.sample(false);
    expect(wish.sample(false)).toBe(false);
    wish.press();
    wish.sample(true);
    wish.sample(false);
    expect(wish.sample(false)).toBe(false);
  });
});
