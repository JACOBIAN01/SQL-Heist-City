import { Group, Scene } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { MASK_SHAPES, PEOPLE, type LookView } from '@heist/shared';
import type { BodyWish, CharacterRig } from './CharacterRig';
import { dressRehearsal } from './dressRehearsal';

describe('dressRehearsal', () => {
  it('shows every person and every mask once, in view, and leaves nobody behind', () => {
    const scene = new Scene();
    const looks: LookView[] = [];
    const createRig = vi.fn(
      (_seed: number, _wish?: BodyWish) =>
        ({
          object: new Group(),
          setLook: (look: LookView) => looks.push(look),
        }) as unknown as CharacterRig,
    );
    const clear = dressRehearsal(scene, createRig);
    expect(createRig.mock.calls.map(([, wish]) => wish?.person)).toEqual(PEOPLE);
    expect(new Set(looks.map((l) => l.mask?.shape))).toEqual(new Set(MASK_SHAPES));
    expect(looks.every((l) => l.outfit !== undefined)).toBe(true);
    scene.traverse((n) => n !== scene && expect(n.frustumCulled).toBe(false));
    expect(scene.children).toHaveLength(1);
    clear();
    expect(scene.children).toHaveLength(0);
  });
});
