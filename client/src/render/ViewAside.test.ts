import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { ViewAside } from './ViewAside';

describe('ViewAside', () => {
  const setup = () => {
    const camera = new PerspectiveCamera(60, 1600 / 900, 0.1, 100);
    const page = document.createElement('div');
    const aside = new ViewAside(camera, page, () => ({ width: 1600, height: 900 }));
    /** Where something straight ahead lands across the window, 0 to 1. */
    const ahead = () => (new Vector3(0, 0, -10).project(camera).x + 1) / 2;
    const run = (covered: number) => {
      for (let i = 0; i < 100; i++) aside.update(covered, 0.05);
    };
    return { camera, page, aside, ahead, run };
  };

  it('centres the view in what the panel leaves free, and comes back', () => {
    const { page, ahead, run, aside } = setup();
    run(800);
    expect(ahead()).toBeCloseTo(0.25, 3);
    expect(page.style.getPropertyValue('--view-aside')).toBe('400px');
    run(0);
    expect(ahead()).toBeCloseTo(0.5, 5);
    expect(aside.update(0, 0.05)).toBe(false);
  });

  it('leaves the view alone under a panel that covers nearly everything', () => {
    const { ahead, run } = setup();
    run(1500);
    expect(ahead()).toBeCloseTo(0.5, 5);
  });
});
