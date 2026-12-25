import { describe, expect, it } from 'vitest';
import { CameraFeel } from './CameraFeel';

const camera = () => ({ position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } });
const moved = (c: ReturnType<typeof camera>) =>
  Math.hypot(c.position.x, c.position.y, c.position.z) +
  Math.hypot(c.rotation.x, c.rotation.y, c.rotation.z);

describe('CameraFeel', () => {
  it('leaves the camera alone while nothing happens', () => {
    const c = camera();
    const feel = new CameraFeel();
    feel.update({ pace: 0 }, 0.1);
    feel.apply(c, 0, 0);
    expect(moved(c)).toBe(0);
    expect(feel.fovScale).toBe(1);
  });

  it('shakes after a jolt and settles again', () => {
    const feel = new CameraFeel();
    feel.jolt(1);
    feel.update({ pace: 0 }, 0.05);
    const c = camera();
    feel.apply(c, 0, 0);
    expect(moved(c)).toBeGreaterThan(0.01);
    for (let i = 0; i < 20; i++) feel.update({ pace: 0 }, 0.05);
    const later = camera();
    feel.apply(later, 0, 0);
    expect(moved(later)).toBe(0);
  });

  it('pushes the camera back, away from where you aim, on a shot', () => {
    const feel = new CameraFeel();
    feel.recoil(0.05);
    const c = camera();
    feel.apply(c, 0, 0); // yaw 0 looks toward −z
    expect(c.position.z).toBeGreaterThan(0.05);
    expect(c.rotation.x).toBe(0);
  });

  it('widens the view at a sprint', () => {
    const feel = new CameraFeel();
    for (let i = 0; i < 60; i++) feel.update({ pace: 1 }, 0.05);
    expect(feel.fovScale).toBeCloseTo(1.1, 2);
  });

  it('sways with steps and breathes when still, but holds steady while aiming', () => {
    const range = (walk: number, aiming: boolean) => {
      const feel = new CameraFeel();
      const heights: number[] = [];
      for (let i = 0; i < 400; i++) {
        feel.update({ pace: 0, walk, onGround: true, rise: 0, aiming }, 1 / 60);
        const c = camera();
        feel.apply(c, 0, 0);
        if (i > 100) heights.push(c.position.y);
      }
      return Math.max(...heights) - Math.min(...heights);
    };
    expect(range(5, false)).toBeGreaterThan(0.015);
    expect(range(5, false)).toBeLessThan(0.05);
    expect(range(0, false)).toBeGreaterThan(0.005);
    expect(range(5, true)).toBeLessThan(range(5, false) / 4);
  });

  it('dips when you land, deeper from higher up, and comes back up', () => {
    const landing = (speed: number) => {
      const feel = new CameraFeel();
      const at = (onGround: boolean, rise: number) => {
        feel.update({ pace: 0, onGround, rise }, 1 / 60);
        const c = camera();
        feel.apply(c, 0, 0);
        return c.position.y;
      };
      at(false, -speed);
      const heights = Array.from({ length: 90 }, () => at(true, 0));
      return { lowest: Math.min(...heights), last: heights.at(-1) as number };
    };
    expect(landing(9).lowest).toBeLessThan(-0.05);
    expect(landing(9).lowest).toBeGreaterThan(-0.25);
    expect(landing(5).lowest).toBeGreaterThan(landing(9).lowest);
    expect(landing(1).lowest).toBeCloseTo(0, 5); // a kerb
    expect(landing(9).last).toBeCloseTo(0, 2);
  });

  it('leans into a bend, and straightens after it', () => {
    const feel = new CameraFeel();
    for (let i = 0; i < 60; i++) feel.update({ pace: 0, side: 1 }, 1 / 60);
    const c = camera();
    feel.apply(c, 0, 0);
    expect(c.rotation.z).toBeLessThan(-0.03);
    for (let i = 0; i < 120; i++) feel.update({ pace: 0, side: 0 }, 1 / 60);
    const after = camera();
    feel.apply(after, 0, 0);
    expect(after.rotation.z).toBeCloseTo(0, 3);
  });

  it('is much gentler with less motion on', () => {
    const run = (calm: boolean) => {
      const feel = new CameraFeel(() => calm);
      feel.jolt(1);
      feel.recoil(0.05);
      feel.update({ pace: 1 }, 0.05);
      const c = camera();
      feel.apply(c, 0, 0);
      return moved(c);
    };
    expect(run(true)).toBeLessThan(run(false) * 0.2);
  });
});
