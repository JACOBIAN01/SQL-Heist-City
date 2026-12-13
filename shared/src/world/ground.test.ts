import { describe, expect, it } from 'vitest';
import { DEFAULT_MOVEMENT_SETTINGS } from '../config/movement';
import { DEFAULT_VEHICLE_SETTINGS } from '../config/vehicles';
import { Button } from '../sim/input';
import { createBody, idleCommand, stepBody } from '../sim/movement';
import { createVehicle, inTheAir, stepVehicle } from '../sim/vehicle';
import { groundAt, type Ramp } from './ground';
import { mapById } from './maps';
import { raycastMap } from './raycast';
import type { GameMap } from './map';

const map = mapById('city') as GameMap;
const ramps = map.ground?.ramps ?? [];
const sedan = DEFAULT_VEHICLE_SETTINGS.kinds.sedan;
const DT = 1 / 60;
const out = map.city?.outskirts;
if (!out) throw new Error('the city has no outskirts');

/** A car at full speed `back` metres before the foot of a ramp, facing up it. */
function runUp(r: Ramp, back: number) {
  const x = (r.rect.minX + r.rect.maxX) / 2 - (r.dirX * (r.rect.maxX - r.rect.minX)) / 2;
  const z = (r.rect.minZ + r.rect.maxZ) / 2 - (r.dirZ * (r.rect.maxZ - r.rect.minZ)) / 2;
  const car = createVehicle(x - r.dirX * back, z - r.dirZ * back, Math.atan2(-r.dirX, -r.dirZ));
  car.speed = sedan.maxSpeed;
  return car;
}
const go = { throttle: 1, steer: 0, handbrake: false };

describe('the ground', () => {
  it('is flat in the city, on the highway and by the sea, and hilly beyond', () => {
    for (const s of [...map.spawns, ...(map.patrolSpots ?? [])])
      expect(groundAt(map, s.x, s.z)).toBe(0);
    for (let x = -200; x <= 200; x += 10)
      for (const z of [-out.road, out.road]) expect(groundAt(map, x, z)).toBe(0);
    expect(groundAt(map, 60, out.waterZ - 1)).toBe(0);
    expect(groundAt(map, 0, -290)).toBeGreaterThan(6);
    expect(groundAt(map, -290, 0)).toBeGreaterThan(6);
  });

  it('is never too steep to drive or walk up', () => {
    for (let x = -298; x <= 298; x += 4)
      for (let z = -298; z <= 298; z += 4) {
        if (
          ramps.some(
            (r) =>
              x > r.rect.minX - 2 &&
              x < r.rect.maxX + 2 &&
              z > r.rect.minZ - 2 &&
              z < r.rect.maxZ + 2,
          )
        )
          continue;
        const h = groundAt(map, x, z);
        expect(Math.abs(groundAt(map, x + 1, z) - h)).toBeLessThan(0.5);
        expect(Math.abs(groundAt(map, x, z + 1) - h)).toBeLessThan(0.5);
      }
  });

  it('carries a body up and down a hill with its feet on it', () => {
    const body = createBody(-40, 0, -225);
    for (let i = 0; i < 60 * 8; i++)
      stepBody(
        body,
        { ...idleCommand(i), moveY: 127, buttons: Button.Sprint },
        DT,
        map,
        DEFAULT_MOVEMENT_SETTINGS,
      );
    expect(body.z).toBeLessThan(-260);
    expect(body.y).toBeCloseTo(groundAt(map, body.x, body.z), 2);
    let off = 0;
    for (let i = 0; i < 60 * 4; i++) {
      stepBody(
        body,
        { ...idleCommand(i, Math.PI), moveY: 127 },
        DT,
        map,
        DEFAULT_MOVEMENT_SETTINGS,
      );
      if (!body.onGround) off++;
    }
    expect(off).toBe(0);
  });

  it('stops a shot at the hillside', () => {
    const d = raycastMap(map, 0, 1.5, -215, 0, 0, -1, 120);
    expect(d).toBeGreaterThan(5);
    expect(d).toBeLessThan(80);
    expect(groundAt(map, 0, -215 - (d ?? 0))).toBeCloseTo(1.5, 0);
  });
});

describe('ramps', () => {
  it.each(ramps.map((r) => [r.id, r] as const))('%s throws a car far and lands it', (_id, r) => {
    const car = runUp(r, 6);
    let longest = 0;
    let from: { x: number; z: number } | undefined;
    for (let i = 0; i < 60 * 4; i++) {
      const lost = stepVehicle(car, go, DT, map, sedan);
      expect(lost, 'hit something').toBe(0);
      if (inTheAir(car, map)) from ??= { x: car.x, z: car.z };
      else if (from) {
        longest = Math.max(longest, Math.hypot(car.x - from.x, car.z - from.z));
        break;
      }
    }
    expect(longest).toBeGreaterThan(r.id.endsWith('hill') ? 8 : 14); // uphill comes to meet it
    expect(longest).toBeLessThan(45);
    expect(car.y).toBeCloseTo(groundAt(map, car.x, car.z), 1);
    expect(car.speed).toBeGreaterThan(sedan.maxSpeed * 0.8);
  });

  it('are solid from behind and from the side', () => {
    const r = ramps[0] as Ramp;
    const car = runUp(r, -(r.rect.maxX - r.rect.minX) - 8); // beyond the high end
    car.yaw += Math.PI; // and back toward it
    let lost = 0;
    for (let i = 0; i < 60 && lost === 0; i++) lost = stepVehicle(car, go, DT, map, sedan);
    expect(lost).toBeGreaterThan(5);
    expect(car.y).toBe(0);
  });

  it('keeps everybody in: no car leaves the world, whatever it jumps off', () => {
    for (const r of ramps) {
      const car = runUp(r, 6);
      for (let i = 0; i < 60 * 12; i++) stepVehicle(car, go, DT, map, sedan);
      expect(Math.abs(car.x)).toBeLessThan(map.halfSize);
      expect(Math.abs(car.z)).toBeLessThan(map.halfSize);
    }
  });
});
