import { Group, Object3D, Scene } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { standStill } from './standStill';

describe('standStill', () => {
  it('leaves things where they are, and does not look at them again', () => {
    const scene = new Scene();
    scene.matrixAutoUpdate = false;
    const wall = new Object3D();
    wall.position.set(3, 0, 0);
    const bank = new Group();
    bank.position.set(10, 0, 0);
    bank.add(wall);
    scene.add(standStill(bank));
    expect(wall.matrixWorld.elements[12]).toBe(13);
    const looked = vi.spyOn(wall, 'updateMatrixWorld');
    const placed = vi.spyOn(wall, 'updateMatrix');
    scene.updateMatrixWorld();
    expect(looked).not.toHaveBeenCalled();
    // Three.js asks for all of it when something above has moved.
    scene.updateMatrixWorld(true);
    expect(looked).toHaveBeenCalled();
    expect(placed).not.toHaveBeenCalled();
    expect(wall.matrixWorld.elements[12]).toBe(13);
  });
});
