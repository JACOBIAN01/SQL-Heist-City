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
    feel.update(0, 0.1);
    feel.apply(c, 0, 0);
    expect(moved(c)).toBe(0);
    expect(feel.fovScale).toBe(1);
  });

  it('shakes after a jolt and settles again', () => {
    const feel = new CameraFeel();
    feel.jolt(1);
    feel.update(0, 0.05);
    const c = camera();
    feel.apply(c, 0, 0);
    expect(moved(c)).toBeGreaterThan(0.01);
    for (let i = 0; i < 20; i++) feel.update(0, 0.05);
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
    for (let i = 0; i < 60; i++) feel.update(1, 0.05);
    expect(feel.fovScale).toBeCloseTo(1.1, 2);
  });

  it('is much gentler with less motion on', () => {
    const run = (calm: boolean) => {
      const feel = new CameraFeel(() => calm);
      feel.jolt(1);
      feel.recoil(0.05);
      feel.update(1, 0.05);
      const c = camera();
      feel.apply(c, 0, 0);
      return moved(c);
    };
    expect(run(true)).toBeLessThan(run(false) * 0.2);
  });
});
