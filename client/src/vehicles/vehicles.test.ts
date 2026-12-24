import { readFileSync, readdirSync, statSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { BufferAttribute, BufferGeometry, type Mesh, type Object3D } from 'three';
import { DEFAULT_VEHICLE_SETTINGS } from '@heist/shared';
import { plain, type CarModel, type CarState } from './CarModel';
import { CAR_KIND, type CarAssets } from './carAssets';
import { CAR_FILES, carList, testCars } from './testCars';
import { MODELS_FOR } from './RemoteVehicles';
import { followAngle } from './PredictedVehicle';

let cars: CarAssets;
beforeAll(async () => {
  cars = await testCars();
});

const meshes = (car: CarModel, visible = false): Mesh[] => {
  const out: Mesh[] = [];
  const add = (n: Object3D) => void ((n as Mesh).isMesh && out.push(n as Mesh));
  if (visible) car.object.traverseVisible(add);
  else car.object.traverse(add);
  return out;
};
const triangles = (g: BufferGeometry | undefined) => (g?.index?.count ?? 0) / 3;

describe('the car files', () => {
  it('hold every car the game maps to a driving spec, in under 10 MB', () => {
    expect([...cars.art.keys()].sort()).toEqual(Object.keys(CAR_KIND).sort());
    for (const [kind, models] of Object.entries(MODELS_FOR))
      for (const model of models) expect(CAR_KIND[model], model).toBe(kind);
    const bytes = readdirSync(CAR_FILES).map((f) => statSync(`${CAR_FILES}${f}`).size);
    expect(bytes.reduce((a, b) => a + b, 0)).toBeLessThan(10e6);
  });

  it('have a picture that belongs to them', () => {
    for (const model of cars.art.keys()) {
      const head = readFileSync(`${CAR_FILES}${model}.webp`).subarray(0, 12).toString('latin1');
      expect(head.slice(8), model).toBe('WEBP');
    }
  });

  it('are about as big as the box the server drives', () => {
    const { kinds } = DEFAULT_VEHICLE_SETTINGS;
    for (const [model, about] of Object.entries(carList())) {
      const spec = kinds[CAR_KIND[model] ?? 'sedan'];
      const [, , length] = (about as unknown as { size: number[] }).size;
      expect(Math.abs((length ?? 0) - spec.length), model).toBeLessThan(0.55);
    }
  });

  it('have only data every graphics chip reads', () => {
    // WebGPU has no single bytes: cars that moved were not drawn at all.
    for (const { parts } of cars.art.values())
      for (const { geometry } of parts.values())
        for (const a of Object.values(geometry.attributes))
          expect(a.array).toBeInstanceOf(Float32Array);
  });

  it('have a body and wheels that pivot at their axles, and simpler copies for further away', () => {
    for (const { id, parts, radius } of cars.art.values()) {
      const wheels =
        id === 'Motorbike' ? ['wheel_fl', 'wheels_back'] : ['wheel_fl', 'wheel_fr', 'wheels_back'];
      for (const name of ['body', 'middle', 'far', ...wheels])
        expect(parts.get(name), `${id} ${name}`).toBeDefined();
      const fl = parts.get('wheel_fl')?.at.position;
      // Front wheels are toward −z (the car faces −z) and on the left (−x).
      expect(fl?.z).toBeLessThan(0);
      if (id !== 'Motorbike') expect(fl?.x).toBeLessThan(0);
      expect(fl?.y).toBeCloseTo(radius, 1);
      const whole = triangles(parts.get('body')?.geometry);
      expect(triangles(parts.get('middle')?.geometry)).toBeLessThan(whole * 0.6);
      expect(triangles(parts.get('far')?.geometry)).toBeLessThan(2000);
    }
  });
});

describe('car paint', () => {
  it('paints one car and not the next, all with one material, and gives the factory colour back', () => {
    const car = cars.create('Sedan', 3);
    const other = cars.create('Sedan', 3);
    const factory = car.look.paint.getHex();
    car.setPaint(0xc0392b);
    expect(car.look.paint.getHex()).toBe(0xc0392b);
    expect(other.look.paint.getHex()).toBe(factory);
    for (const mesh of [...meshes(car), ...meshes(other)])
      expect(mesh.material).toBe(cars.material);
    car.setPaint(undefined);
    expect(car.look.paint.getHex()).toBe(factory);
  });

  it('gives cars of a kind different colours', () => {
    const seen = new Set(
      Array.from({ length: 12 }, (_, id) => cars.create('Sedan', id).look.paint.getHex()),
    );
    expect(seen.size).toBeGreaterThan(6);
  });
});

describe('CarModel', () => {
  it('places the car, steers the front wheels and rolls all of them', () => {
    const car = cars.create('Sedan');
    expect(car.wheelCount).toBe(3);
    car.pose({ y: 0, x: 5, z: -3, yaw: 1, steer: 0.4 }, 0.5);
    expect(car.isMoving).toBe(true);
    expect(car.object.position.toArray()).toEqual([5, 0, -3]);
    expect(car.object.rotation.y).toBe(1);
    const fl = car.object.getObjectByName('Sedan_wheel_fl') as Object3D;
    const back = car.object.getObjectByName('Sedan_wheels_back') as Object3D;
    expect(fl.rotation.y).toBe(0.4);
    expect(back.rotation.y).toBe(0);
    expect(back.rotation.x).toBeLessThan(0); // rolled forward
  });

  it('is one mesh while parked, and in parts once it moves', () => {
    const car = cars.create('Taxi');
    car.pose({ y: 0, x: 0, z: 0, yaw: 0, steer: 0 }, 0, false);
    const [still, ...more] = meshes(car, true);
    expect(more).toHaveLength(0);
    // The merged mesh has every part: as many triangles as body and wheels together.
    const parts = ['body', 'wheel_fl', 'wheel_fr', 'wheels_back'].map((name) =>
      triangles(cars.art.get('Taxi')?.parts.get(name)?.geometry),
    );
    expect(triangles(still?.geometry)).toBe(parts.reduce((a, b) => a + b, 0));
    car.pose({ y: 0, x: 0, z: -1, yaw: 0, steer: 0 }, 1);
    expect(meshes(car, true)).toHaveLength(4);
  });

  it('is drawn simpler from further away, without flickering at the edge', () => {
    const car = cars.create('Van');
    const names = (d: number) => {
      car.seenFrom(d);
      return meshes(car, true).map((m) => m.name);
    };
    expect(names(10)).toEqual(['Van_still']);
    expect(names(33)).toEqual(['Van_middle']);
    expect(names(31)).toEqual(['Van_middle']);
    expect(names(25)).toEqual(['Van_still']);
    expect(names(150)).toEqual(['Van_far']);
  });

  it('shows what state it is in on every part, wherever it is seen from', () => {
    const car = cars.create('Cop', 7);
    const state: CarState = {
      lamps: 0.5,
      brakes: 1,
      damage: 0.3,
      burnt: true,
      people: 2,
      roof: -1,
    };
    car.setState(state);
    expect(car.look.state.toArray()).toEqual([car.look.state.x, 0.5, 1, 0.3]);
    expect(car.look.more.toArray()).toEqual([7, -1, 2, 1]);
    for (const mesh of meshes(car)) expect(Object.values(mesh.userData)).toContain(car.look);
  });

  it('refuses a model that is not in the file', () => {
    expect(() => cars.create('Tank')).toThrow(/Tank/);
  });
});

describe('followAngle', () => {
  it('closes part of the gap each frame, the short way round', () => {
    expect(followAngle(0, 1, 1 / 60, 5)).toBeGreaterThan(0);
    expect(followAngle(0, 1, 1 / 60, 5)).toBeLessThan(0.1);
    const across = followAngle(3.1, -3.1, 1, 50);
    expect(Math.abs(Math.atan2(Math.sin(across + 3.1), Math.cos(across + 3.1)))).toBeLessThan(0.01);
  });
});

describe('plain', () => {
  it('copies what a byte stands for into plain numbers, which every graphics chip reads', () => {
    const from = new BufferGeometry();
    from.setAttribute('_glow', new BufferAttribute(new Uint8Array([0, 255]), 1, true));
    const { _glow: glow } = plain(from).attributes;
    expect(glow?.array).toBeInstanceOf(Float32Array);
    expect([glow?.getX(0), glow?.getX(1)]).toEqual([0, 1]);
  });
});
