import { describe, expect, it } from 'vitest';
import { skyAt } from './dayNight';
import { SkyDome } from './SkyDome';
import { float, roughness } from 'three/tsl';
import { isOne, SKY } from './skyLight';

describe('SKY', () => {
  it('is what the dome was last given, for everything lit by it', () => {
    const dome = new SkyDome();
    const state = skyAt(17.5);
    dome.apply(state);
    expect(SKY.horizon.value.equals(state.horizon)).toBe(true);
    expect(SKY.ground.value.equals(state.groundColor)).toBe(true);
    expect(SKY.glow.value.equals(state.lightColor)).toBe(true);
    expect(SKY.strength.value).toBe(state.skyLight);
    // A copy: greying the sky for the weather must not change the hour itself.
    dome.uniform('horizon').setRGB(0, 0, 0);
    expect(state.horizon.r).toBeGreaterThan(0);
  });
});

describe('isOne', () => {
  it('knows the soft light, asked for at blur 1, from a mirror as rough as its material', () => {
    expect(isOne(float(1))).toBe(true);
    expect(isOne(float(0.5))).toBe(false);
    expect(isOne(roughness)).toBe(false);
  });
});
