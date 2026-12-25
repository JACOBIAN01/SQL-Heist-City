import type { VehicleWire } from '@heist/shared';

/** Slowing down faster than this (m/s²) is braking. */
const BRAKES_AT = 1.5;
/** They stay on this long after (s), so that they do not flicker with every small change. */
const HOLD = 0.25;
/** Standing still, or as good as (m/s). */
const STILL = 0.2;

/** Whether one car's brake lights are on, worked out from how its speed changes. */
export class BrakeLights {
  private speed: number | undefined;
  private left = 0;

  update({ speed }: Pick<VehicleWire, 'speed'>, dtSeconds: number): boolean {
    const slowing = Math.abs(this.speed ?? speed) - Math.abs(speed);
    this.left = slowing > BRAKES_AT * dtSeconds ? HOLD : Math.max(0, this.left - dtSeconds);
    this.speed = speed;
    // Standing in traffic, the foot is on the brake.
    return this.left > 0 || Math.abs(speed) < STILL;
  }
}
