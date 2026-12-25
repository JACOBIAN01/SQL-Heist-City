import { VehicleFlag, type VehicleSettings, type VehicleWire } from '@heist/shared';
import { ALL_ROUND, type LightGrid, type StreetLight } from '../render/LightGrid';

/** Cars further than this (m) light nothing you would notice. */
const RANGE = 170;
/** Both headlights as one beam: white, a little cool, dipped onto the road. */
const HEAD = { reach: 38, r: 420, g: 440, b: 470, dip: -0.12, edge: 0.84, core: 0.985 } as const;
/** The red behind a car, driving and braking. */
const TAIL = { reach: 6, driving: 9, braking: 34 } as const;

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

/** Whether somebody is at the wheel: only then are a car's lights on. */
export const inUse = (car: VehicleWire): boolean =>
  !(car.flags & VehicleFlag.Wreck) && (car.driver !== 0 || (car.flags & VehicleFlag.Traffic) !== 0);

/**
 * What cars throw on the street at night (55.2): a beam ahead, red behind, more of it when they
 * brake. Only cars with somebody at the wheel have their lights on.
 */
export class CarLights {
  private readonly head = light();
  private readonly tail = light();

  constructor(
    private readonly settings: VehicleSettings,
    private readonly braking: (id: number) => boolean,
  ) {}

  /** `dark`: 0 by day … 1 at night. */
  shine(
    into: LightGrid,
    cars: Iterable<VehicleWire>,
    viewer: { readonly x: number; readonly z: number },
    dark: number,
  ): void {
    if (dark < 0.05) return;
    for (const car of cars) {
      if (Math.abs(car.x - viewer.x) > RANGE || Math.abs(car.z - viewer.z) > RANGE) continue;
      if (inUse(car)) this.one(into, car, dark, this.braking(car.id));
    }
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
    tail.x = car.x - fx * (half + 0.8);
    tail.z = car.z - fz * (half + 0.8);
    tail.y = car.y + 0.75;
    tail.reach = TAIL.reach;
    tail.r = (braking ? TAIL.braking : TAIL.driving) * dark;
    tail.g = tail.r * 0.05;
    tail.b = tail.r * 0.03;
    into.add(tail);
  }
}
