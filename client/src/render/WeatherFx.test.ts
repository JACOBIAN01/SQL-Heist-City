import { PerspectiveCamera, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ATMOSPHERE_SETTINGS } from '@heist/shared';
import { CLEAR_VISIBILITY, visibility } from './haze';
import { addLighting } from './lighting';
import { WeatherFx, pinnedWeather } from './WeatherFx';

const cfg = DEFAULT_ATMOSPHERE_SETTINGS.weather;

function make() {
  const scene = new Scene();
  const lighting = addLighting(scene);
  const fx = new WeatherFx(scene, lighting, cfg);
  const camera = new PerspectiveCamera();
  camera.position.set(10, 2, -5);
  return { lighting, fx, camera };
}

describe('WeatherFx', () => {
  it('leaves the sky alone and draws no rain when it is clear', () => {
    const { fx, camera } = make();
    fx.set({ rain: 0, fog: 0, kind: 'clear' });
    fx.frame(0.016, camera);
    expect(visibility.value).toBe(CLEAR_VISIBILITY);
    expect(fx.drops.mesh.visible).toBe(false);
  });

  it('pulls the fog in as it thickens', () => {
    const { fx, camera } = make();
    fx.set({ rain: 0, fog: 1, kind: 'fog' });
    fx.frame(0.016, camera);
    expect(visibility.value).toBeCloseTo(170 * cfg.fogVisibility);
    const thick = visibility.value;
    fx.set({ rain: 0, fog: 0.3, kind: 'fog' });
    fx.frame(0.016, camera);
    expect(visibility.value).toBeGreaterThan(thick * 3);
  });

  it('takes the sun away and lights the shade when it is overcast', () => {
    const { lighting, fx, camera } = make();
    fx.set({ rain: 1, fog: 0.6, kind: 'storm' });
    fx.frame(0.016, camera);
    expect(lighting.sun.intensity).toBeLessThan(lighting.state.lightIntensity * 0.2);
    expect(lighting.sky.uniform('strength')).toBeGreaterThan(lighting.state.skyLight);
    fx.set({ rain: 0, fog: 0, kind: 'clear' });
    fx.frame(0.016, camera);
    expect(lighting.sun.intensity).toBe(lighting.state.lightIntensity);
  });

  it('draws more streaks the harder it rains, around the camera, in a single draw call', () => {
    const { fx, camera } = make();
    fx.set({ rain: 0.5, fog: 0, kind: 'rain' });
    fx.frame(0.016, camera);
    const half = fx.drops.mesh.geometry.instanceCount;
    fx.set({ rain: 1, fog: 0, kind: 'storm' });
    fx.frame(0.016, camera);
    expect(fx.drops.mesh.visible).toBe(true);
    expect(fx.drops.mesh.geometry.instanceCount).toBeGreaterThan(half);
  });

  it('leaves you more to see in a storm than in fog', () => {
    const { fx, camera } = make();
    fx.set({ rain: 1, fog: 0.6, kind: 'storm' });
    fx.frame(0.016, camera);
    const storm = visibility.value;
    fx.set({ rain: 0, fog: 0.6, kind: 'fog' });
    fx.frame(0.016, camera);
    expect(storm).toBeGreaterThan(visibility.value * 1.5);
  });

  it('draws no streaks when the setting is zero, though fog still works', () => {
    const scene = new Scene();
    const fx = new WeatherFx(scene, addLighting(scene), { ...cfg, rainDrops: 0 });
    fx.set({ rain: 1, fog: 0.6, kind: 'storm' });
    fx.frame(0.016, new PerspectiveCamera());
    expect(fx.drops.mesh.visible).toBe(false);
  });
});

describe('pinnedWeather', () => {
  const real = { rain: 0.2, fog: 0.1, kind: 'rain' as const };
  it('uses the real weather unless the address names a kind', () => {
    expect(pinnedWeather(null, real)).toBe(real);
    expect(pinnedWeather('nonsense', real)).toBe(real);
    expect(pinnedWeather('storm', real).rain).toBe(1);
  });
});
