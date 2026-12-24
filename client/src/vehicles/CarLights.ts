import { VehicleFlag, type VehicleSettings, type VehicleWire } from '@heist/shared';
import { ALL_ROUND, type LightGrid, type StreetLight } from '../render/LightGrid';

/** Cars further than this (m) light nothing you would notice. */
const RANGE = 170;
/** Both headlights as one beam: white, a little cool, dipped onto the road. */
const HEAD = { reach: 38, r: 420, g: 440, b: 470, dip: -0.12, edge: 0.84, core: 0.985 } as const;
/** The red behind a car, driving and braking. */
const TAIL = { reach: 6, driving: 12, braking: 55 } as const;
/** Slowing down faster than this (m/s²) is braking. */
const BRAKES_AT = 1.5;
/** The brake lights stay on this long after (s), so they do not flicker with every small change. */
const HOLD = 0.25;
const MANY = 400;

interface Seen {
  speed: number;
  /** Seconds the brake lights stay on. */
  braking: number;
}

const light = (): StreetLight => ({
  ...ALL_ROUND,
  x: 0,
  y: 0,
  z: 0,
  reach: 1,
  r: 0,
  g: 0,
  b: 0,
  mains: false,
});

/**
 * What cars throw on the street at night (55.2): a beam ahead, red behind, more of it when they
 * brake. Only cars with somebody at the wheel have their lights on.
 */
export class CarLights {
  private readonly seen = new Map<number, Seen>();
  private readonly head = light();
  private readonly tail = light();

  constructor(private readonly settings: VehicleSettings) {}

  /** `dark`: 0 by day … 1 at night. */
  shine(
    into: LightGrid,
    cars: Iterable<VehicleWire>,
    viewer: { readonly x: number; readonly z: number },
    dark: number,
    dtSeconds: number,
  ): void {
    if (dark < 0.05) return;
    // Cars that left the match are not worth keeping track of.
    if (this.seen.size > MANY) this.seen.clear();
    for (const car of cars) {
      if (Math.abs(car.x - viewer.x) > RANGE || Math.abs(car.z - viewer.z) > RANGE) continue;
      if (!car.driver && !(car.flags & VehicleFlag.Traffic)) continue;
      if (car.flags & VehicleFlag.Wreck) continue;
      this.one(into, car, dark, this.brakes(car, dtSeconds));
    }
  }

  /** Whether a car's brake lights are on. */
  private brakes(car: VehicleWire, dt: number): boolean {
    let seen = this.seen.get(car.id);
    if (!seen) this.seen.set(car.id, (seen = { speed: car.speed, braking: 0 }));
    const slowing = Math.abs(seen.speed) - Math.abs(car.speed);
    seen.braking = slowing > BRAKES_AT * dt ? HOLD : Math.max(0, seen.braking - dt);
    seen.speed = car.speed;
    // Standing in traffic, the foot is on the brake.
    return seen.braking > 0 || Math.abs(car.speed) < 0.2;
  }

  private one(into: LightGrid, car: VehicleWire, dark: number, braking: boolean): void {
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const half = this.settings.kinds[car.kind].length / 2;
    const { head, tail } = this;
    // A little ahead of the lamps, so that the beam does not catch the car's own nose.
    head.x = car.x + fx * (half + 0.15);
    head.z = car.z + fz * (half + 0.15);
    head.y = car.y + 0.7;
    const flat = Math.sqrt(1 - HEAD.dip * HEAD.dip);
    head.dx = fx * flat;
    head.dy = HEAD.dip;
    head.dz = fz * flat;
    head.reach = HEAD.reach;
    head.edge = HEAD.edge;
    head.core = HEAD.core;
    head.r = HEAD.r * dark;
    head.g = HEAD.g * dark;
    head.b = HEAD.b * dark;
    into.add(head);
    tail.x = car.x - fx * (half + 0.3);
    tail.z = car.z - fz * (half + 0.3);
    tail.y = car.y + 0.75;
    tail.reach = TAIL.reach;
    tail.r = (braking ? TAIL.braking : TAIL.driving) * dark;
    tail.g = tail.r * 0.05;
    tail.b = tail.r * 0.03;
    into.add(tail);
  }
}
