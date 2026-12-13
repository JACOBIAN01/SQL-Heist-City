import { describe, expect, it } from 'vitest';
import { DEFAULT_MOVEMENT_SETTINGS as cfg } from '../config/movement';
import { DEFAULT_VEHICLE_SETTINGS, vehicleSpecSchema } from '../config/vehicles';
import { box, type GameMap } from '../world/map';
import { coverNormal } from './cover';
import { Button, SIM_DT, type InputCommand } from './input';
import { createBody, idleCommand, stepBody, type BodyState } from './movement';
import { createVehicle, type CarFootprint } from './vehicle';

/** A wall along x from −3 to 3 at z = −2 … −1.5, as tall as given. */
const walled = (height: number): GameMap => ({
  id: 't',
  halfSize: 50,
  boxes: [box('wall', 0, -1.75, 6, height, 0.5)],
  spawns: [],
});
const HIGH = walled(3);
const LOW = walled(1);
const cmd = (over: Partial<InputCommand> = {}): InputCommand => ({
  ...idleCommand(0),
  buttons: Button.Cover,
  ...over,
});
const run = (
  body: BodyState,
  c: InputCommand,
  ticks: number,
  map: GameMap,
  cars: CarFootprint[] = [],
) => {
  for (let i = 0; i < ticks; i++) stepBody(body, c, SIM_DT, map, cfg, 1, cars);
};

describe('cover', () => {
  it('puts your back to the wall in reach, and knows the way out', () => {
    const b = createBody(0, 0, -0.6);
    run(b, cmd(), 30, HIGH);
    expect(b.cover).toBeGreaterThan(0);
    expect(b.z).toBeCloseTo(-1.5 + cfg.radius, 1);
    expect(coverNormal(b.cover).z).toBeCloseTo(1, 2);
    expect(b.crouching).toBe(false);
  });

  it('does nothing with no wall in reach', () => {
    const b = createBody(0, 0, 3);
    run(b, cmd(), 10, HIGH);
    expect(b.cover).toBe(0);
  });

  it('crouches behind something low and stands up to shoot over it', () => {
    const b = createBody(0, 0, -0.9);
    run(b, cmd(), 30, LOW);
    expect(b.crouching).toBe(true);
    run(b, cmd({ buttons: Button.Cover | Button.Aim }), 10, LOW);
    expect(b.crouching).toBe(false);
    expect(b.cover).toBeGreaterThan(0);
    expect(b.lean).toBe(0);
  });

  it('slides along the wall and stops where it ends', () => {
    const b = createBody(0, 0, -1);
    run(b, cmd({ moveX: 127 }), 240, HIGH);
    expect(b.cover).toBeGreaterThan(0);
    expect(b.x).toBeGreaterThan(2.7);
    expect(b.x).toBeLessThan(3.05);
  });

  it('leans round the end to aim and comes back behind it', () => {
    const b = createBody(0, 0, -1);
    run(b, cmd({ moveX: 127 }), 240, HIGH);
    const home = b.x;
    run(b, cmd({ buttons: Button.Cover | Button.Aim }), 30, HIGH);
    expect(Math.abs(b.lean)).toBe(85);
    expect(b.x).toBeGreaterThan(3.4);
    run(b, cmd(), 30, HIGH);
    expect(b.lean).toBe(0);
    expect(b.x).toBeCloseTo(home, 2);
  });

  it('does not lean in the middle of a long wall', () => {
    const b = createBody(0, 0, -1);
    run(b, cmd({ buttons: Button.Cover | Button.Aim }), 30, HIGH);
    expect(b.lean).toBe(0);
  });

  it('is left by walking away from the wall, by jumping and by letting go', () => {
    for (const out of [
      cmd({ moveY: -127 }),
      cmd({ buttons: Button.Cover | Button.Jump }),
      cmd({ buttons: 0 }),
    ]) {
      const b = createBody(0, 0, -1);
      run(b, cmd(), 20, HIGH);
      run(b, out, 1, HIGH);
      expect(b.cover).toBe(0);
    }
  });

  it('works behind a parked car, not behind a moving one', () => {
    const state = createVehicle(0, 0, 0.5);
    const spec = vehicleSpecSchema.parse(DEFAULT_VEHICLE_SETTINGS.kinds.sedan);
    const car: CarFootprint = { state, spec };
    const flat: GameMap = { id: 'f', halfSize: 50, boxes: [], spawns: [] };
    const side = car.spec.width / 2 + 0.5;
    const at = () => createBody(Math.cos(0.5) * side, 0, -Math.sin(0.5) * side);
    const behind = at();
    run(behind, cmd(), 30, flat, [car]);
    expect(behind.cover).toBeGreaterThan(0);
    expect(behind.crouching).toBe(true);
    state.speed = 3;
    const exposed = at();
    run(exposed, cmd(), 5, flat, [car]);
    expect(exposed.cover).toBe(0);
  });
});
