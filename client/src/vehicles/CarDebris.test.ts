import { beforeAll, describe, expect, it } from 'vitest';
import { Scene } from 'three';
import type { GameMap } from '@heist/shared';
import { CarDebris } from './CarDebris';
import type { CarAssets } from './carAssets';
import { testCars } from './testCars';

const open: GameMap = { id: 'open', halfSize: 300, boxes: [], spawns: [] };
const car = { id: 5, x: 10, y: 0, z: -4, yaw: 1 };
let cars: CarAssets;
beforeAll(async () => {
  cars = await testCars(['Sedan', 'Motorbike']);
});

const setup = () => {
  const scene = new Scene();
  const debris = new CarDebris(
    scene,
    () => open,
    () => 0.7,
  );
  const heights = () => scene.children.map((m) => m.position.y);
  return { scene, debris, heights };
};

describe('CarDebris', () => {
  it('throws the front wheels and the bonnet up, and they come to lie on the road', () => {
    const { scene, debris, heights } = setup();
    debris.burst(car, cars.create('Sedan', 5));
    expect(debris.count).toBe(3);
    const before = heights();
    for (let i = 0; i < 12; i++) debris.update(1 / 60);
    heights().forEach((y, i) => expect(y).toBeGreaterThan(before[i] ?? 0));
    for (let i = 0; i < 900; i++) debris.update(1 / 60);
    for (const { position } of scene.children) {
      expect(position.y).toBeLessThan(0.2);
      expect(Math.hypot(position.x - car.x, position.z - car.z)).toBeLessThan(15);
    }
  });

  it('clears them away after a while, and never keeps more than a few', () => {
    const { scene, debris } = setup();
    for (let i = 0; i < 20; i++) debris.burst(car, cars.create('Sedan', i));
    expect(debris.count).toBe(24);
    for (let i = 0; i < 500; i++) debris.update(0.1);
    expect(debris.count).toBe(0);
    expect(scene.children).toHaveLength(0);
  });

  it('has a small sheet for a bonnet, and none off a motorbike', () => {
    const bonnet = cars.create('Sedan').loose.find((p) => !p.wheel);
    expect(bonnet?.geometry.getAttribute('position').count).toBeGreaterThan(30);
    expect(bonnet?.at.z).toBeLessThan(-0.8);
    expect(cars.create('Motorbike').loose).toHaveLength(1);
  });
});
