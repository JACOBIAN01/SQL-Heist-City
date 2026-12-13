import { describe, expect, it } from 'vitest';
import { BodyFacing, wrapAngle } from './BodyFacing';

const still = { vx: 0, vz: 0 };
/** Velocity of somebody running at `speed` toward `yaw`. */
const running = (yaw: number, speed = 6) => ({
  vx: -Math.sin(yaw) * speed,
  vz: -Math.cos(yaw) * speed,
});
const settle = (f: BodyFacing, input: Parameters<BodyFacing['update']>[0], seconds = 1) => {
  for (let t = 0; t < seconds; t += 1 / 60) f.update(input, 1 / 60);
};

describe('BodyFacing', () => {
  it('lets the camera circle a standing player without turning them', () => {
    const f = new BodyFacing(1);
    settle(f, { ...still, aimYaw: 3, aiming: false });
    expect(f.yaw).toBeCloseTo(1);
  });

  it('turns to where the player runs, even toward the camera', () => {
    const f = new BodyFacing(0);
    settle(f, { ...running(3), aimYaw: 0, aiming: false });
    expect(Math.abs(wrapAngle(f.yaw - 3))).toBeLessThan(0.01);
    expect(f.heading).toBe(0);
  });

  it('squares to the crosshair while aiming and reports sideways travel', () => {
    const f = new BodyFacing(0);
    settle(f, { ...running(Math.PI / 2), aimYaw: 0, aiming: true });
    expect(f.yaw).toBeCloseTo(0, 2);
    expect(f.heading).toBeCloseTo(Math.PI / 2, 2);
  });

  it('turns the short way round', () => {
    const f = new BodyFacing(3);
    f.update({ ...running(-3), aimYaw: 0, aiming: false }, 1 / 60);
    expect(Math.abs(f.yaw)).toBeGreaterThan(3);
  });

  it('leans into a turn at speed, within a limit, and straightens afterwards', () => {
    const f = new BodyFacing(0);
    for (let i = 0; i < 6; i++) f.update({ ...running(1.5), aimYaw: 0, aiming: false }, 1 / 60);
    expect(f.lean).toBeGreaterThan(0.02);
    expect(f.lean).toBeLessThanOrEqual(0.22);
    settle(f, { ...running(1.5), aimYaw: 0, aiming: false }, 2);
    expect(Math.abs(f.lean)).toBeLessThan(0.01);
  });
});
