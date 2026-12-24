import { describe, expect, it } from 'vitest';
import { DEFAULT_VEHICLE_SETTINGS, VehicleFlag, type VehicleWire } from '@heist/shared';
import type { LightGrid, StreetLight } from '../render/LightGrid';
import { CarLights } from './CarLights';

const car = (over: Partial<VehicleWire> = {}): VehicleWire => ({
  id: 1,
  kind: 'sedan',
  variant: 0,
  x: 10,
  y: 0,
  z: 20,
  vy: 0,
  yaw: 0,
  steer: 0,
  speed: 10,
  driver: 3,
  slide: 0,
  hp: 100,
  flags: 0,
  ...over,
});

describe('CarLights', () => {
  const shine = (lights: CarLights, cars: VehicleWire[], dark = 1): StreetLight[] => {
    const out: StreetLight[] = [];
    const grid = { add: (l: StreetLight) => out.push({ ...l }) } as unknown as LightGrid;
    lights.shine(grid, cars, { x: 0, z: 0 }, dark, 0.016);
    return out;
  };

  it('shines ahead of a car and red behind it', () => {
    const [head, tail] = shine(new CarLights(DEFAULT_VEHICLE_SETTINGS), [car()]);
    // Yaw 0 drives toward −z.
    expect(head?.z).toBeLessThan(20 - 1.5);
    expect(head?.dz).toBeLessThan(-0.9);
    expect(tail?.z).toBeGreaterThan(20 + 1.5);
    expect(tail?.r).toBeGreaterThan(10 * (tail?.g ?? 1));
  });

  it('is brighter behind while braking', () => {
    const lights = new CarLights(DEFAULT_VEHICLE_SETTINGS);
    const before = shine(lights, [car()])[1]?.r ?? 0;
    expect(shine(lights, [car({ speed: 9 })])[1]?.r).toBeGreaterThan(before * 2);
    for (let i = 0; i < 30; i++) shine(lights, [car({ speed: 9 })]);
    expect(shine(lights, [car({ speed: 9 })])[1]?.r).toBe(before);
  });

  it('leaves parked cars, wrecks and the day dark', () => {
    const lights = new CarLights(DEFAULT_VEHICLE_SETTINGS);
    expect(shine(lights, [car({ driver: 0 })])).toHaveLength(0);
    expect(shine(lights, [car({ driver: 0, flags: VehicleFlag.Traffic })])).toHaveLength(2);
    expect(shine(lights, [car({ flags: VehicleFlag.Wreck })])).toHaveLength(0);
    expect(shine(lights, [car()], 0)).toHaveLength(0);
  });
});
