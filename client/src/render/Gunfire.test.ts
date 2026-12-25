import { Matrix4, Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_VEHICLE_SETTINGS,
  box,
  createVehicle,
  vehicleSpecSchema,
  type GameMap,
} from '@heist/shared';
import { Gunfire } from './Gunfire';
import { surfaceAt } from './surfaceHit';

const map: GameMap = { id: 't', halfSize: 50, boxes: [box('wall', 0, -5, 6, 3, 1)], spawns: [] };
const car = {
  state: createVehicle(10, 0),
  spec: vehicleSpecSchema.parse(DEFAULT_VEHICLE_SETTINGS.kinds.sedan),
};

describe('surfaceAt', () => {
  it('knows walls, the road, cars and thin air apart', () => {
    expect(surfaceAt(map, [], 1, 1.5, -4.5)).toEqual({ material: 'wall', nx: 0, ny: 0, nz: 1 });
    expect(surfaceAt(map, [], 3, 1.5, -5)).toMatchObject({ material: 'wall', nx: 1 });
    expect(surfaceAt(map, [], 1, 0, 4)).toMatchObject({ material: 'ground', ny: 1 });
    expect(surfaceAt(map, [car], 10 + car.spec.width / 2, 0.8, 0)).toMatchObject({
      material: 'metal',
      nx: 1,
    });
    expect(surfaceAt(map, [car], 0, 8, 20)).toBeUndefined();
  });
});

describe('Gunfire', () => {
  const setup = () => {
    const street = { dust: vi.fn(), sparks: vi.fn(), muzzle: vi.fn(), floor: () => 0 };
    const g = new Gunfire(
      new Scene(),
      street,
      map,
      () => [car],
      () => ({ x: 0, y: 1, z: 0 }),
    );
    return { g, street };
  };

  it('leaves a hole in a wall, none in a car or a person', () => {
    const { g, street } = setup();
    g.impact({ x: 1, y: 1.5, z: -4.5 });
    expect(g.marks.mesh.count).toBe(1);
    expect(street.dust).toHaveBeenCalledTimes(1);
    g.impact({ x: 10 + car.spec.width / 2, y: 0.8, z: 0 });
    g.impact({ x: 2, y: 1, z: 2 }, true);
    expect(g.marks.mesh.count).toBe(1);
  });

  it('reuses the oldest hole once all are used', () => {
    const { g } = setup();
    for (let i = 0; i < 400; i++) g.impact({ x: 1, y: 1.5, z: -4.5 });
    expect(g.marks.mesh.count).toBe(160);
  });

  const shot = {
    muzzle: new Vector3(0, 1.4, -0.7),
    breech: new Vector3(0, 1.4, -0.1),
    way: new Vector3(0, 0, -1),
  };

  it('throws brass that lies flat on the floor and is gone after a while', () => {
    const { g, street } = setup();
    g.shot('rifle', shot);
    expect(street.muzzle).toHaveBeenCalledTimes(1);
    g.update(0.1);
    expect(g.casings.mesh.visible).toBe(true);
    for (let i = 0; i < 300; i++) g.update(1 / 60);
    const at = new Matrix4();
    g.casings.mesh.getMatrixAt(0, at);
    const long = new Vector3();
    at.extractBasis(long, new Vector3(), new Vector3());
    expect(at.elements[13]).toBeLessThan(0.012); // on the floor
    expect(at.elements[13]).toBeGreaterThan(0.005);
    expect(Math.abs(long.normalize().y)).toBeLessThan(0.03); // on its side
    expect(at.elements[12]).toBeGreaterThan(0.3); // out to the right
    for (let i = 0; i < 220; i++) g.update(0.1);
    expect(g.casings.mesh.visible).toBe(false);
  });

  it('keeps the case of a bolt-action rifle in it, and shows nothing far away', () => {
    const { g, street } = setup();
    g.shot('sniper', shot);
    g.update(0.1);
    expect(g.casings.mesh.visible).toBe(false);
    g.shot('rifle', { ...shot, muzzle: new Vector3(200, 1, 0) });
    expect(street.muzzle).toHaveBeenCalledTimes(1);
  });
});
