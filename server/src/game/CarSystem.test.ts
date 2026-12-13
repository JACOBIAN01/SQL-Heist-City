import { describe, expect, it } from 'vitest';
import {
  Button,
  DEFAULT_MATCH_SETTINGS,
  DEFAULT_MOVEMENT_SETTINGS,
  DEFAULT_VEHICLE_SETTINGS,
  PROTOCOL_VERSION,
  VehicleFlag,
  box,
  type GameMap,
  type InputCommand,
  type VehicleMessage,
} from '@heist/shared';
import { Match } from './Match';
import type { Player } from './Player';
import { FakeConnection } from './testing';

const { damage: CAR, kinds } = DEFAULT_VEHICLE_SETTINGS;
const TICKS = DEFAULT_MATCH_SETTINGS.tickRate;

/** An open lot: a sedan (1), an SUV beside it (2), a two-seater (3) and a motorbike (4); a wall ahead. */
const LOT: GameMap = {
  id: 'lot',
  halfSize: 400,
  unarmedStart: true,
  boxes: [box('wall', 0, -60, 200, 4, 2)],
  spawns: [{ x: 3, z: 40, yaw: 0 }],
  parkedCars: [
    { x: 0, z: 0, yaw: 0, kind: 'sedan', variant: 0 },
    { x: 5, z: 0, yaw: 0, kind: 'suv', variant: 0 },
    { x: 30, z: 0, yaw: 0, kind: 'sports', variant: 0 },
    { x: -30, z: 0, yaw: 0, kind: 'motorbike', variant: 0 },
  ],
};

function setup() {
  const match = new Match({
    map: LOT,
    settings: { ...DEFAULT_MATCH_SETTINGS, sandboxDummies: 0 },
    now: () => 0,
  });
  const join = (name: string) => {
    const connection = new FakeConnection();
    const result = match.join(PROTOCOL_VERSION, name, connection);
    if (!result.ok) throw new Error('join failed');
    result.player.protectedUntilTick = 0;
    return { player: result.player, connection };
  };
  let seq = 0;
  const input = (p: Player, over: Partial<InputCommand> = {}, ticks = 1) => {
    for (let i = 0; i < ticks; i++) {
      match.receiveInput(
        p.id,
        Array.from({ length: 3 }, () => ({
          seq: ++seq,
          moveX: 0,
          moveY: 0,
          yaw: 0,
          pitch: 0,
          buttons: 0,
          viewLagMs: 0,
          ...over,
        })),
      );
      match.step();
    }
  };
  const ask = (p: Player, body: { action: 'enter'; vehicle: number } | { action: 'exit' }) =>
    match.vehicleRequest(p, { t: 'vehicle', ref: 1, ...body } as VehicleMessage);
  /** Puts somebody at a car's door and in it. */
  const board = (p: Player, id: number) => {
    const car = match.vehicles.get(id);
    if (!car) throw new Error('no car');
    match.teleport(p, car.state.x - car.spec.width / 2 - 0.8, 0, car.state.z);
    return ask(p, { action: 'enter', vehicle: id });
  };
  const car = (id: number) => {
    const found = match.vehicles.get(id);
    if (!found) throw new Error('no car');
    return found;
  };
  const steps = (n: number) => {
    for (let i = 0; i < n; i++) match.step();
  };
  return { match, join, input, ask, board, car, steps };
}

describe('seats (41.5)', () => {
  it('sits squad-mates beside the driver until the car is full, and takes them along', () => {
    const { join, input, board, car } = setup();
    const [a, b, c] = ['Ana', 'Ben', 'Cy'].map((n) => join(n).player) as [Player, Player, Player];
    for (const p of [a, b, c]) p.squad = 7;
    board(a, 3);
    expect(board(b, 3)).toMatchObject({ ok: true });
    expect(board(c, 3)).toMatchObject({ ok: false, reason: 'taken' }); // a two-seater
    expect(car(3)).toMatchObject({ driver: a.id, passengers: [b.id, 0, 0] });
    // Only the driver steers.
    input(b, { moveY: 127 }, 5);
    expect(car(3).state.speed).toBe(0);
    input(a, { moveY: 127 }, 10);
    expect(b.body.z).toBe(car(3).state.z);
    expect(b.body.z).toBeLessThan(-1);
  });

  it('frees a seat when its passenger gets out or leaves the match', () => {
    const { match, join, ask, board, car } = setup();
    const a = join('Ana').player;
    const b = join('Ben').player;
    a.squad = b.squad = 7;
    board(a, 1);
    board(b, 1);
    expect(ask(b, { action: 'exit' })).toMatchObject({ ok: true });
    expect(car(1).passengers).toEqual([0, 0, 0]);
    board(b, 1);
    match.leave(b.id);
    expect(car(1).passengers).toEqual([0, 0, 0]);
    expect(car(1).driver).toBe(a.id);
  });
});

describe('carjacking and jumping out (41.7)', () => {
  it('pulls a stranger out of a slow car and takes the wheel', () => {
    const { join, board, car } = setup();
    const a = join('Ana').player;
    const b = join('Ben').player;
    board(a, 1);
    expect(board(b, 1)).toMatchObject({ ok: true });
    expect(car(1).driver).toBe(b.id);
    expect(a.vehicleId).toBe(0);
    expect(a.body.down).toBeGreaterThan(0);
  });

  it('cannot reach into a car that is going too fast', () => {
    const { join, board, car } = setup();
    const a = join('Ana').player;
    const b = join('Ben').player;
    board(a, 1);
    car(1).state.speed = DEFAULT_VEHICLE_SETTINGS.jackMaxSpeed + 1;
    expect(board(b, 1)).toMatchObject({ ok: false, reason: 'too_fast' });
  });

  it('throws and hurts somebody who jumps out at speed, and the car rolls on', () => {
    const { join, input, ask, board, car } = setup();
    const a = join('Ana').player;
    board(a, 1);
    input(a, { moveY: 127 }, 25);
    const speed = car(1).state.speed;
    const before = a.hp;
    expect(ask(a, { action: 'exit' })).toMatchObject({ ok: true });
    expect(a.body.down).toBeGreaterThan(0);
    expect(a.body.vz).toBeLessThan(-3); // still going the car's way
    expect(a.hp).toBeLessThan(before);
    expect(a.alive).toBe(true);
    expect(a.kills).toBe(0);
    input(a, {}, 1);
    expect(car(1).state.speed).toBeGreaterThan(speed / 2);
  });
});

describe('shooting from cars (41.6)', () => {
  it('fires a pistol out of the window and hits people on foot', () => {
    const { match, join, input, board } = setup();
    const a = join('Ana');
    const b = join('Ben').player;
    board(a.player, 1);
    a.player.giveWeapon('pistol', 12);
    match.teleport(b, 0, 0, -12);
    match.step();
    const before = b.hp;
    // From the eye above the roof, down at somebody's chest.
    input(a.player, { buttons: Button.Fire, pitch: -0.06 }, 20);
    expect(a.player.ammo).toBeLessThan(12);
    expect(b.hp).toBeLessThan(before);
  });
});

describe('car damage (41.4)', () => {
  it('stops bullets, protects who is behind it, and lets less through to who is inside', () => {
    const { match, join, input, board, car } = setup();
    const shooter = join('Ana').player;
    const behind = join('Ben').player;
    const inside = join('Cy').player;
    shooter.giveWeapon('pistol', 99);
    match.teleport(shooter, -DEFAULT_MOVEMENT_SETTINGS.shoulder, 0, 12); // aiming straight down x = 0
    match.teleport(behind, 0, 0, -6);
    match.step();
    const before = behind.hp;
    input(shooter, { buttons: Button.Fire, pitch: -0.06 }, 20);
    expect(behind.hp).toBe(before);
    expect(car(1).health).toBeLessThan(kinds.sedan.hp);
    board(inside, 1);
    const sat = inside.hp;
    input(shooter, { buttons: Button.Fire, pitch: -0.05 }, 20);
    expect(inside.hp).toBeLessThan(sat);
  });

  it('is dented by a hard crash, not by a touch', () => {
    const { join, input, board, car } = setup();
    const a = join('Ana').player;
    board(a, 1);
    input(a, { moveY: 127 }, 5);
    expect(car(1).health).toBe(kinds.sedan.hp);
    input(a, { moveY: 127 }, 120); // into the wall
    expect(car(1).health).toBeLessThan(kinds.sedan.hp - 20);
  });

  it('burns, blows up, hurts and throws those near, and comes back as a new car', () => {
    const { match, join, board, car, steps } = setup();
    const bomber = join('Ana');
    const near = join('Ben').player;
    const far = join('Cy').player;
    match.teleport(bomber.player, 0, 0, 60);
    match.teleport(near, 0, 0, 5);
    match.teleport(far, 0, 0, 30);
    match.cars.hurt(car(1), 999, bomber.player);
    steps(2);
    const flags = () =>
      bomber.connection
        .of('snapshot')
        .flatMap((s) => s.vehicles)
        .filter((v) => v.id === 1)
        .at(-1)?.flags ?? 0;
    expect(flags() & VehicleFlag.Burning).toBeTruthy();
    expect(near.hp).toBe(far.hp); // not yet: there is time to run
    steps(CAR.burnSeconds * TICKS);
    expect(flags() & VehicleFlag.Wreck).toBeTruthy();
    expect(bomber.connection.of('event').filter((e) => e.event.e === 'blast')).toHaveLength(1);
    expect(near.hp).toBeLessThan(far.hp);
    expect(near.body.down).toBeGreaterThan(0);
    // The SUV parked beside it took some too.
    expect(car(2).health).toBeLessThan(kinds.suv.hp);
    expect(board(far, 1)).toMatchObject({ ok: false, reason: 'unknown_vehicle' });
    match.teleport(far, 0, 0, 200);
    match.teleport(near, 0, 0, 205);
    match.teleport(bomber.player, 0, 0, 210);
    steps((CAR.wreckSeconds + 2) * TICKS);
    expect(car(1).wrecked).toBe(false);
    expect(car(1).health).toBe(kinds.sedan.hp);
  });

  it('nobody sits through an explosion, and it counts for whoever shot the car', () => {
    const { match, join, board, car, steps } = setup();
    const bomber = join('Ana').player;
    const driver = join('Ben').player;
    match.teleport(bomber, 0, 0, 60);
    board(driver, 1);
    match.cars.hurt(car(1), 999, bomber);
    steps(CAR.burnSeconds * TICKS + 2);
    expect(driver.alive).toBe(false);
    expect(bomber.kills).toBe(1);
  });
});

describe('motorbikes (41.8)', () => {
  it('are quick but throw their rider in a crash', () => {
    expect(kinds.motorbike.accel).toBeGreaterThan(kinds.sports.accel);
    expect(kinds.motorbike.hp).toBeLessThan(kinds.sports.hp);
    const { join, input, board, car } = setup();
    const a = join('Ana').player;
    expect(board(a, 4)).toMatchObject({ ok: true });
    for (let i = 0; i < 100 && a.vehicleId; i++) input(a, { moveY: 127 });
    expect(a.vehicleId).toBe(0);
    expect(car(4).driver).toBe(0);
    expect(a.body.down).toBeGreaterThan(0);
    expect(a.hp).toBeLessThan(100);
  });
});
