import { describe, expect, it, vi } from 'vitest';
import { Scene } from 'three';
import { HEIST_MAP, type VaultView } from '@heist/shared';
import type { StreetEffects } from '../render/StreetEffects';
import { HackScene } from './HackScene';

const setup = () => {
  const scene = new Scene();
  const effects = { sparks: vi.fn(), dust: vi.fn(), heal: vi.fn() };
  const jolt = vi.fn();
  let here: { x: number; y: number; z: number } | undefined = { x: 5, y: 0, z: 5 };
  const hacks = new HackScene({
    scene,
    map: HEIST_MAP,
    effects: effects as unknown as StreetEffects,
    feel: { jolt },
    placeOf: () => here,
    me: () => ({ x: 5, y: 0, z: 5 }),
    calm: () => false,
  });
  return { scene, effects, jolt, hacks, leave: () => (here = undefined) };
};

describe('what a right answer does', () => {
  it('brings a gun by drone, which lets go and flies off', () => {
    const { scene, effects, hacks } = setup();
    hacks.onSolved({ t: 'solved', id: 3, what: 'supplies' });
    expect(hacks.drones.count).toBe(1);
    for (let i = 0; i < 20; i++) hacks.update(0.1);
    expect(effects.sparks).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 20; i++) hacks.update(0.1);
    expect(hacks.drones.count).toBe(0);
    expect(scene.children).toHaveLength(0);
  });

  it('sends nothing to somebody out of sight', () => {
    const { hacks, leave, effects } = setup();
    leave();
    hacks.onSolved({ t: 'solved', id: 3, what: 'supplies' });
    hacks.onSolved({ t: 'solved', id: 3, what: 'health' });
    expect(hacks.drones.count).toBe(0);
    expect(effects.heal).not.toHaveBeenCalled();
  });

  it('cuts the power for each lock, and blows the door with the last', () => {
    const { hacks, effects } = setup();
    const id = HEIST_MAP.vaults?.[0]?.id ?? '';
    const view = (opened: number) => [{ id, tier: 1, locks: 2, opened } as VaultView];
    hacks.onVaults(view(0));
    hacks.update(1);
    expect(hacks.blackout.dark).toBe(0);
    hacks.onVaults(view(1));
    hacks.update(1);
    expect(hacks.blackout.dark).toBeGreaterThan(0.9);
    expect(effects.sparks).not.toHaveBeenCalled();
    hacks.onVaults(view(2));
    expect(effects.sparks).toHaveBeenCalledTimes(1);
  });
});
