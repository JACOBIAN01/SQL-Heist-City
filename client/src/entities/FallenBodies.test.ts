import { Group, Scene } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { BodyWish, CharacterRig } from './CharacterRig';
import { FallenBodies } from './FallenBodies';

function setup() {
  const scene = new Scene();
  const collapse = vi.fn();
  const dispose = vi.fn();
  const createRig = vi.fn(
    (_seed: number, _wish?: BodyWish) =>
      ({ object: new Group(), collapse, dispose, update: () => {} }) as unknown as CharacterRig,
  );
  const bodies = new FallenBodies(scene, createRig);
  return { scene, bodies, collapse, createRig, dispose };
}
const at = { x: 1, y: 3, z: 2 };

describe('FallenBodies', () => {
  it('lays a body where the player fell, facing the same way', () => {
    const { scene, bodies, collapse } = setup();
    bodies.add(1, at, 0.5);
    expect(scene.children[0]?.position).toMatchObject(at);
    expect(scene.children[0]?.rotation.y).toBe(0.5);
    expect(collapse).toHaveBeenCalledOnce();
  });

  it('leaves a fallen officer in uniform', () => {
    const { bodies, createRig } = setup();
    bodies.add(7, at, 0, undefined, 'swat');
    expect(createRig).toHaveBeenCalledWith(7, expect.objectContaining({ uniform: 'swat' }));
  });

  it('clears bodies away after a while', () => {
    const { scene, bodies, dispose } = setup();
    bodies.add(1, at, 0);
    bodies.update(19);
    expect(bodies.count).toBe(1);
    bodies.update(2);
    expect(bodies.count).toBe(0);
    expect(scene.children).toHaveLength(0);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('keeps a fixed number, the oldest going first', () => {
    const { scene, bodies } = setup();
    for (let i = 0; i < 20; i++) bodies.add(i, { ...at, x: i }, 0);
    expect(bodies.count).toBe(8);
    expect(scene.children[0]?.position.x).toBe(12);
  });
});
