import { describe, expect, it, vi } from 'vitest';
import { BufferAttribute, BufferGeometry, Group, Matrix4, Scene } from 'three';
import {
  DEFAULT_VEHICLE_SETTINGS,
  box,
  createVehicle,
  vehicleSpecSchema,
  type GameMap,
} from '@heist/shared';
import { Bits } from './Bits';
import { BrokenGlass } from './BrokenGlass';
import { Impacts } from './Impacts';
import { Marks } from './Marks';
import { surfaceAt } from './surfaceHit';
import type { Pane, Struck, Target } from './targets';
import { traceMesh } from './traceMesh';

const map: GameMap = {
  id: 't',
  halfSize: 50,
  boxes: [box('wall', 0, -5, 6, 3, 1), box('crate', 20, 0, 1, 1, 1)],
  spawns: [],
};
const car = {
  state: createVehicle(10, 0),
  spec: vehicleSpecSchema.parse(DEFAULT_VEHICLE_SETTINGS.kinds.sedan),
};

describe('surfaceAt', () => {
  it('knows walls, crates, the road, cars and thin air apart', () => {
    expect(surfaceAt(map, [], 1, 1.5, -4.5)).toEqual({ stuff: 'stone', nx: 0, ny: 0, nz: 1 });
    expect(surfaceAt(map, [], 3, 1.5, -5)).toMatchObject({ stuff: 'stone', nx: 1 });
    expect(surfaceAt(map, [], 20, 0.5, 0.5)).toMatchObject({ stuff: 'wood', nz: 1 });
    expect(surfaceAt(map, [], 1, 0, 4)).toMatchObject({ stuff: 'tar', ny: 1 });
    expect(surfaceAt(map, [car], 10 + car.spec.width / 2, 0.8, 0)).toMatchObject({
      stuff: 'metal',
      car: true,
      nx: 1,
    });
    expect(surfaceAt(map, [car], 0, 8, 20)).toBeUndefined();
  });
});

describe('traceMesh', () => {
  /** Two squares, 2 m wide, that look toward +z: one at z = 0 and one at z = -1. */
  const g = new BufferGeometry();
  const at = [0, -1].flatMap((z) => [-1, 0, z, 1, 0, z, 1, 2, z, -1, 2, z]);
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const back = { x: 0, y: 0, z: -1 };

  it('finds the nearest triangle that faces the ray, and which way it looks', () => {
    const hit = traceMesh(g, { x: 0.5, y: 0.5, z: 3 }, back, 10);
    expect(hit?.far).toBeCloseTo(3);
    expect(hit?.corner).toBe(0);
    expect([hit?.nx, hit?.ny, hit?.nz].map((n) => Math.round(n ?? 9) + 0)).toEqual([0, 0, 1]);
    expect(traceMesh(g, { x: -0.5, y: 1.5, z: 3 }, back, 10)?.corner).toBe(3);
  });

  it('misses beside them, too far away, and from behind', () => {
    expect(traceMesh(g, { x: 1.5, y: 1, z: 3 }, back, 10)).toBeUndefined();
    expect(traceMesh(g, { x: 0, y: 1, z: 3 }, back, 2.9)).toBeUndefined();
    expect(traceMesh(g, { x: 0, y: 1, z: -3 }, { x: 0, y: 0, z: 1 }, 10)).toBeUndefined();
  });

  it('looks only at the part it is given', () => {
    expect(traceMesh(g, { x: 0.5, y: 0.5, z: 3 }, back, 10, 6, 6)?.far).toBeCloseTo(4);
  });

  it('follows a slanted ray', () => {
    const s = Math.SQRT1_2;
    const hit = traceMesh(g, { x: -1.5, y: 1, z: 1 }, { x: s, y: 0, z: -s }, 5);
    expect(hit?.far).toBeCloseTo(Math.SQRT2);
  });
});

const paneAt = (key: string, over: Partial<Pane> = {}) => {
  const state = { broken: false };
  const pane: Pane = {
    key,
    x: 0,
    y: 1.5,
    z: 0,
    ax: 1,
    az: 0,
    nx: 0,
    nz: 1,
    wide: 1,
    tall: 1.4,
    colour: 0xffffff,
    holds: 2,
    flat: true,
    get broken() {
      return state.broken;
    },
    setBroken: (b) => void (state.broken = b),
    ...over,
  };
  return pane;
};

describe('BrokenGlass (62.4)', () => {
  const setup = (capacity = 4) => {
    const pieces = { throw: vi.fn() };
    const marks = { forget: vi.fn() };
    const glass = new BrokenGlass(new Scene(), pieces, marks, () => 0, capacity);
    return { glass, pieces, marks };
  };

  it('cracks first, falls out when it has had enough, and then lets bullets through', () => {
    const { glass, pieces, marks } = setup();
    const crack = vi.fn();
    const pane = paneAt('a', { crack });
    expect(glass.hit(pane)).toBe(false);
    expect(crack).toHaveBeenCalledTimes(1);
    expect(glass.hit(pane)).toBe(true);
    expect(pane.broken).toBe(true);
    expect(marks.forget).toHaveBeenCalledWith('a');
    expect(pieces.throw).toHaveBeenCalledTimes(1);
    expect(glass.mesh.count).toBe(1);
    expect(glass.hit(pane)).toBe(false);
    expect(pieces.throw).toHaveBeenCalledTimes(1);
  });

  it('gives way at once to a heavy bullet', () => {
    expect(setup().glass.hit(paneAt('a'), 3)).toBe(true);
  });

  it('mends the oldest window once too many are broken', () => {
    const { glass } = setup(2);
    const panes = ['a', 'b', 'c'].map((k) => paneAt(k));
    for (const p of panes) glass.shatter(p, 1);
    expect(panes.map((p) => p.broken)).toEqual([false, true, true]);
  });
});

describe('Bits', () => {
  it('fall, come to rest on the floor, lie there, and are gone in the end', () => {
    const bits = new Bits(new Scene(), 'chips', 20, 5);
    bits.update(0.1);
    expect(bits.mesh.visible).toBe(false);
    const from = { x: 0, y: 1, z: 0, nx: 0, ny: 0, nz: 1 };
    bits.throw({ ...from, count: 6, speed: 3, size: 0.05, colour: 0xff0000, floor: 0.15 });
    for (let i = 0; i < 180; i++) bits.update(1 / 60);
    const at = new Matrix4();
    for (let i = 0; i < 6; i++) {
      bits.mesh.getMatrixAt(i, at);
      expect(at.elements[13]).toBeGreaterThan(0.149);
      expect(at.elements[13]).toBeLessThan(0.2);
    }
    for (let i = 0; i < 50; i++) bits.update(0.1);
    expect(bits.mesh.visible).toBe(false);
  });
});

describe('Marks', () => {
  const MARK = { x: 0, y: 1, z: 0, nx: 0, ny: 0, nz: 1, kind: 'metal', size: 0.1 } as const;
  const place = (marks: Marks, i = 0) => {
    const at = new Matrix4();
    marks.mesh.getMatrixAt(i, at);
    return at.elements;
  };

  it('ride along with what they are on, and go when it does', () => {
    const marks = new Marks(new Scene(), 4);
    const world = new Group();
    const rider = new Group();
    world.add(rider);
    marks.add({ ...MARK, fresh: 0xffffff, rider });
    rider.position.set(5, 0, 0);
    rider.updateMatrixWorld(true);
    marks.update();
    expect(place(marks)[12]).toBeCloseTo(5);
    rider.removeFromParent();
    marks.update();
    expect(place(marks)[0]).toBe(0);
  });

  it('are forgotten with the pane they were on, and reuse the oldest', () => {
    const marks = new Marks(new Scene(), 3);
    marks.add({ ...MARK, fresh: 0, on: 'pane' });
    marks.add({ ...MARK, fresh: 0 });
    marks.forget('pane');
    expect(place(marks, 0)[0]).toBe(0);
    expect(place(marks, 1)[0]).toBeCloseTo(0.1);
    for (let i = 0; i < 9; i++) marks.add({ ...MARK, fresh: 0 });
    expect(marks.mesh.count).toBe(3);
  });
});

describe('Impacts (62.3)', () => {
  const setup = (struck?: Struck, panes: Pane[] = []) => {
    const street = { dust: vi.fn(), sparks: vi.fn(), explosion: vi.fn(), floor: () => 0 };
    const target: Target = { strike: vi.fn(() => struck), panesNear: () => panes };
    const impacts = new Impacts(
      new Scene(),
      street,
      map,
      () => [car],
      () => ({ x: 0, y: 1, z: 0 }),
      () => [target],
      () => 0.5,
    );
    return { impacts, street, target };
  };
  const wall = { x: 1, y: 1.5, z: -4.5 };
  const gun = { x: 1, y: 1.5, z: 0 };
  const hit: Struck = { far: 1, x: 1, y: 1.5, z: -4.7, nx: 0, ny: 0, nz: 1, stuff: 'brick' };

  it('leaves dust and a hole in a wall, and only a puff of cloth on a person', () => {
    const { impacts, street } = setup();
    impacts.bullet(wall, false, gun);
    expect(impacts.marks.mesh.count).toBe(1);
    expect(street.dust).toHaveBeenCalledTimes(1);
    impacts.bullet({ x: 2, y: 1, z: 2 }, true, gun);
    expect(impacts.marks.mesh.count).toBe(1);
    expect(street.dust).toHaveBeenCalledTimes(2);
  });

  it('puts the hole where the wall is seen, not where the box is', () => {
    const { impacts } = setup(hit);
    impacts.bullet(wall, false, gun);
    const at = new Matrix4();
    impacts.marks.mesh.getMatrixAt(0, at);
    expect(at.elements[14]).toBeCloseTo(-4.7, 1);
  });

  it('sparks where a car is hit, without a hole in the air over its bonnet', () => {
    const { impacts, street } = setup();
    impacts.bullet({ x: 10 + car.spec.width / 2, y: 0.8, z: 0 }, false, { x: 15, y: 0.8, z: 0 });
    expect(street.sparks).toHaveBeenCalled();
    expect(impacts.marks.mesh.count).toBe(0);
  });

  it('breaks a window with the second bullet and lets the third through', () => {
    const pane = paneAt('w');
    const { impacts } = setup({ ...hit, stuff: 'glass', pane });
    const thrown = vi.spyOn(impacts.glass, 'throw');
    impacts.bullet(wall, false, gun);
    expect(pane.broken).toBe(false);
    impacts.bullet(wall, false, gun);
    expect(pane.broken).toBe(true);
    const before = thrown.mock.calls.length;
    impacts.bullet(wall, false, gun);
    expect(thrown.mock.calls.length).toBe(before);
  });

  it('looks closely at only so many bullets a frame', () => {
    const { impacts, target } = setup(hit);
    for (let i = 0; i < 40; i++) impacts.bullet(wall, false, gun);
    expect(target.strike).toHaveBeenCalledTimes(10);
    impacts.update(0.016);
    impacts.bullet(wall, false, gun);
    expect(target.strike).toHaveBeenCalledTimes(11);
  });

  it('burns the ground and breaks the windows near a blast', () => {
    const [near, far] = [paneAt('near', { x: 3 }), paneAt('far', { x: 14.5 })];
    const { impacts, street } = setup(undefined, [near, far]);
    impacts.blast({ x: 0, y: 0, z: 0 });
    expect(street.explosion).toHaveBeenCalledTimes(1);
    expect(impacts.marks.mesh.count).toBe(1);
    expect([near.broken, far.broken]).toEqual([true, false]);
  });
});
