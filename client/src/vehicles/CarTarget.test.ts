import { describe, expect, it } from 'vitest';
import { BufferAttribute, BufferGeometry, Object3D } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { CarModel, WINDOWS, windowAt, type CarArt } from './CarModel';
import { CarTarget } from './CarTarget';
import { newLook } from './carMaterial';

/** A car that is no more than its left side: a wall 1.4 m high at x = -0.8. */
function sideOnly(): CarModel {
  const g = new BufferGeometry();
  const at = [-0.8, 0, -2, -0.8, 0, 2, -0.8, 1.4, 2, -0.8, 1.4, -2];
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const art: CarArt = {
    id: 'side',
    layer: 0,
    parts: new Map([['body', { geometry: g, at: new Object3D() }]]),
    radius: 0.3,
    cabin: [1, 1.4, -1, 1.6],
    paints: [],
  };
  const model = new CarModel(art, new MeshStandardNodeMaterial());
  model.pose({ x: 10, y: 0, z: 5, yaw: Math.PI / 2, steer: 0 }, 0);
  return model;
}

describe('windowAt', () => {
  const { cabin } = newLook(0, 0, [1, 1.4, -1, 1.6]);
  const at = (x: number, y: number, z: number, ny: number, nz: number) =>
    windowAt(cabin, { x, y, z }, { y: ny, z: nz });

  it('tells the windows of a car from its doors and roof', () => {
    expect(at(0, 1.2, -0.8, 0.88, -0.47)).toBe('front'); // it lies nearly flat
    expect(at(0, 1.2, 1.5, 0.5, 0.86)).toBe('back');
    expect(at(-0.7, 1.2, -0.2, 0.3, 0)).toBe('leftFront');
    expect(at(0.7, 1.2, 0.9, 0.3, 0)).toBe('rightBack');
    expect(at(-0.8, 0.7, 0, 0, 0)).toBeUndefined();
    expect(at(0, 1.39, 0.4, 1, 0)).toBeUndefined();
  });

  it('knows of none on a motorbike', () => {
    expect(windowAt(newLook(0, 0, [0, 0, 0, 0]).cabin, { x: 0, y: 1, z: 0 }, { y: 0, z: -1 })).toBe(
      undefined,
    );
  });
});

describe('CarTarget (62.3)', () => {
  // Turned a quarter to its left, its left side looks toward +z.
  const model = sideOnly();
  const target = new CarTarget(() => [[7, model]]);
  const shoot = (y: number) => target.strike({ x: 10.2, y, z: 9 }, { x: 0, y: 0, z: -1 }, 6);

  it('meets the door where it is drawn, and the hole rides along', () => {
    const hit = shoot(0.6);
    expect(hit?.stuff).toBe('metal');
    expect(hit?.z).toBeCloseTo(5.8);
    expect(hit?.nz).toBeCloseTo(1);
    expect(hit?.rider).toBe(model.object);
  });

  it('breaks a window, which a wreck has none of and a repaired car has back', () => {
    const pane = shoot(1.2)?.pane;
    expect(pane?.key).toMatch(/^car:7:left/);
    pane?.crack?.();
    expect(pane?.broken).toBe(false);
    pane?.setBroken(true);
    expect(shoot(1.2)?.pane?.broken).toBe(true);
    expect(target.panesNear({ x: 10, y: 0, z: 5 }, 5)).toHaveLength(WINDOWS.length - 1);
    const fine = { lamps: 0, brakes: 0, damage: 0.4, burnt: false, people: 0, roof: 0 };
    model.setState(fine);
    expect(shoot(1.2)?.pane?.broken).toBe(true);
    model.setState({ ...fine, damage: 0 });
    expect(shoot(1.2)?.pane?.broken).toBe(false);
    model.setState({ ...fine, damage: 1, burnt: true });
    expect(target.panesNear({ x: 10, y: 0, z: 5 }, 5)).toHaveLength(0);
  });
});
