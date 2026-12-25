import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Scene } from 'three';
import {
  DEFAULT_VEHICLE_SETTINGS,
  VehicleFlag,
  idleCommand,
  type GameMap,
  type VehicleWire,
} from '@heist/shared';
import { CameraRig } from '../render/CameraRig';
import { Particles } from '../render/Particles';
import { StreetEffects } from '../render/StreetEffects';
import { CarEffects } from './CarEffects';
import { rollOf } from './CarModel';
import type { CarAssets } from './carAssets';
import { CHASE_RIG, ChaseCamera } from './ChaseCamera';
import { testCars } from './testCars';
import { OwnCar } from './OwnCar';
import { ON_THE_BAR, ON_THE_DRIVER, RemoteVehicles } from './RemoteVehicles';

const open: GameMap = { id: 'open', halfSize: 300, boxes: [], spawns: [] };
const { kinds } = DEFAULT_VEHICLE_SETTINGS;
const wire = (over: Partial<VehicleWire> = {}): VehicleWire => ({
  id: 1,
  kind: 'motorbike',
  variant: 0,
  x: 0,
  y: 0,
  z: 0,
  vy: 0,
  yaw: 0,
  steer: 0,
  speed: 0,
  driver: 0,
  slide: 0,
  hp: 100,
  flags: 0,
  ...over,
});
let assets: CarAssets;
beforeAll(async () => {
  assets = await testCars(['Motorbike']);
});
const bikes = () => assets;

describe('ChaseCamera (41.2)', () => {
  const setup = () => {
    const look = {
      currentYaw: 2,
      currentPitch: 0.4,
      setLook(yaw: number, pitch: number) {
        this.currentYaw = yaw;
        this.currentPitch = pitch;
      },
    };
    const camera = new PerspectiveCamera();
    const chase = new ChaseCamera(new CameraRig(camera, open, CHASE_RIG), look);
    const run = (seconds: number, yaw: number, speed = 10, busy = false) => {
      for (let i = 0; i < seconds * 60; i++)
        chase.update({ x: 0, y: 0, z: 0, yaw, speed }, kinds.sedan, busy, 1 / 60);
    };
    return { look, camera, chase, run };
  };

  it('starts behind the car and follows it round', () => {
    const { look, camera, run } = setup();
    run(0.05, 0);
    expect(look.currentYaw).toBeCloseTo(0);
    expect(camera.position.z).toBeGreaterThan(5);
    run(3, 1);
    expect(look.currentYaw).toBeCloseTo(1, 1);
  });

  it('lets the player look around, then swings back once the mouse rests', () => {
    const { look, run } = setup();
    run(0.1, 0);
    look.setLook(1.5, 0);
    run(1, 0);
    expect(look.currentYaw).toBeCloseTo(1.5);
    run(4, 0);
    expect(look.currentYaw).toBeCloseTo(0, 1);
  });

  it('stays on the target while shooting, and where it was put while parked', () => {
    const { look, run } = setup();
    run(0.1, 0);
    look.setLook(1.5, 0);
    run(5, 0, 10, true);
    expect(look.currentYaw).toBeCloseTo(1.5);
    run(5, 0, 0);
    expect(look.currentYaw).toBeCloseTo(1.5);
  });

  it('drops back with speed', () => {
    const { camera, run } = setup();
    run(1, 0, 0);
    const near = camera.position.z;
    run(2, 0, kinds.sedan.maxSpeed);
    expect(camera.position.z).toBeGreaterThan(near + 1);
  });
});

describe('OwnCar', () => {
  const setup = (driver: number, me: number) => {
    const vehicles = new RemoteVehicles(new Scene(), DEFAULT_VEHICLE_SETTINGS);
    vehicles.setAssets(bikes());
    vehicles.onSnapshot(0, [wire({ driver, passengers: [9, 0, 0] })], []);
    const car = new OwnCar(vehicles, DEFAULT_VEHICLE_SETTINGS, open, () => me);
    car.sync(1, 0);
    return { vehicles, car };
  };

  it('answers the driver’s own keys at once', () => {
    const { vehicles, car } = setup(4, 4);
    expect(car.driving).toBe(true);
    for (let i = 1; i < 30; i++) car.predict({ ...idleCommand(i, 0), moveY: 127 });
    expect(car.state?.speed).toBeGreaterThan(3);
    const drawn = car.draw(1, 1 / 60);
    // Effects and riders go by the car as drawn.
    expect(vehicles.drawnState(1)?.z).toBe(drawn?.z);
  });

  it('only rides along in another seat', () => {
    const { vehicles, car } = setup(4, 9);
    expect(car.aboard).toBe(true);
    expect(car.driving).toBe(false);
    expect(vehicles.ownId).toBe(0); // drawn like everybody's
    expect(car.draw(1, 1 / 60)).toMatchObject({ id: 1 });
    car.sync(0, 0);
    expect(car.aboard).toBe(false);
  });
});

describe('the motorbike (41.8)', () => {
  it('is drawn with wheels that turn, and leans into a bend', () => {
    const model = bikes().create('Motorbike');
    expect(model.wheelCount).toBe(2);
    const left = { speed: 15, steer: 0.1, slide: 0 };
    expect(rollOf(left, kinds.motorbike)).toBeGreaterThan(0.2);
    expect(rollOf({ ...left, steer: -0.1 }, kinds.motorbike)).toBeLessThan(-0.2);
    // A car's body rolls a little the other way.
    expect(rollOf(left, kinds.sedan)).toBeLessThan(0);
    expect(rollOf(left, kinds.sedan)).toBeGreaterThan(-0.1);
  });

  it('shows who is riding it, one behind the other', () => {
    const v = new RemoteVehicles(new Scene(), DEFAULT_VEHICLE_SETTINGS);
    v.onSnapshot(0, [wire({ driver: 4, passengers: [9, 0, 0] })], []);
    const riders = v.riders(new Map());
    expect([...riders.keys()]).toEqual([4, 9]);
    expect(riders.get(9)?.z).toBeGreaterThan(riders.get(4)?.z ?? 0);
    expect(riders.get(4)?.grip).toBe(ON_THE_BAR);
    expect(riders.get(9)?.grip).toBe(ON_THE_DRIVER);
  });
});

describe('CarEffects (41.3)', () => {
  const play = (car: Partial<VehicleWire>, then: Partial<VehicleWire> = {}, seconds = 1) => {
    const street = new StreetEffects(new Scene(), () => 0.5);
    const spies = {
      tyre: vi.spyOn(street, 'tyreSmoke'),
      engine: vi.spyOn(street, 'engineSmoke'),
      flame: vi.spyOn(street, 'flame'),
      sparks: vi.spyOn(street, 'sparks'),
      drag: vi.spyOn(street.marks, 'drag'),
    };
    const effects = new CarEffects(street, DEFAULT_VEHICLE_SETTINGS);
    const at = { x: 0, z: 0 };
    effects.update([wire({ kind: 'sedan', ...car })], at, 1 / 60);
    for (let i = 0; i < seconds * 60; i++)
      effects.update([wire({ kind: 'sedan', ...car, ...then })], at, 1 / 60);
    return spies;
  };

  it('smokes and marks the road while sliding, and not otherwise', () => {
    const slide = play({ speed: 10, slide: 5 });
    expect(slide.tyre.mock.calls.length).toBeGreaterThan(15);
    expect(slide.drag).toHaveBeenCalled();
    expect(play({ speed: 10 }).tyre).not.toHaveBeenCalled();
  });

  it('sparks when it hits something', () => {
    expect(play({ speed: 15 }, { speed: -3 }).sparks).toHaveBeenCalledTimes(1);
  });

  it('smokes when damaged, black when nearly done for, and burns at the end', () => {
    expect(play({ hp: 80 }).engine).not.toHaveBeenCalled();
    expect(play({ hp: 40 }).engine.mock.calls[0]?.[3]).toBe(false);
    expect(play({ hp: 10 }).engine.mock.calls[0]?.[3]).toBe(true);
    expect(play({ hp: 0, flags: VehicleFlag.Burning }).flame).toHaveBeenCalled();
  });

  it('throws up earth on open ground, nothing in the air, and thuds when it comes down', () => {
    const street = new StreetEffects(new Scene(), () => 0.5);
    const dirt = vi.spyOn(street, 'dirt');
    const onLand = vi.fn();
    const effects = new CarEffects(street, DEFAULT_VEHICLE_SETTINGS, {
      map: { id: 'field', halfSize: 100, boxes: [], spawns: [] },
      loose: () => true,
      onLand,
    });
    const run = (car: Partial<VehicleWire>) => {
      for (let i = 0; i < 30; i++)
        effects.update([wire({ kind: 'sedan', speed: 15, ...car })], { x: 0, z: 0 }, 1 / 60);
      return dirt.mock.calls.length;
    };
    const rolling = run({});
    expect(rolling).toBeGreaterThan(3);
    expect(run({ y: 2, vy: -6 })).toBe(rolling);
    expect(onLand).not.toHaveBeenCalled();
    run({});
    expect(onLand).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ speed: 15 }), 6);
  });

  it('does nothing for cars far away', () => {
    expect(play({ x: 200, speed: 10, slide: 5 }).tyre).not.toHaveBeenCalled();
  });
});

describe('Particles', () => {
  it('fade out, free their place, and never grow past the pool', () => {
    const p = new Particles(new Scene(), 10, false);
    const puff = {
      x: 0,
      y: 1,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0.5,
      size: 1,
      grow: 0,
      color: 0xffffff,
      alpha: 1,
      gravity: 0,
    };
    for (let i = 0; i < 25; i++) p.add(puff);
    p.update(0.1);
    expect(p.count).toBe(10);
    expect(p.points.visible).toBe(true);
    p.update(0.5);
    expect(p.count).toBe(0);
    expect(p.points.visible).toBe(false);
  });
});
