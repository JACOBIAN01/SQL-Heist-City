import { describe, expect, it } from 'vitest';
import { Object3D, PerspectiveCamera, Scene } from 'three';
import { skyAt } from './dayNight';
import { addLighting } from './lighting';

describe('addLighting', () => {
  it('applies a time of day to the light, the shade, the haze and the sky', () => {
    const scene = new Scene();
    const lighting = addLighting(scene);
    const night = skyAt(23);
    lighting.apply(night);
    expect(lighting.state).toBe(night);
    expect(lighting.sun.intensity).toBe(night.lightIntensity);
    expect(lighting.sky.uniform('horizon').equals(night.horizon)).toBe(true);
    expect((scene as unknown as { fogNode?: object }).fogNode).toBeDefined();
    expect(lighting.sky.uniform('strength')).toBe(night.skyLight);
    expect((scene as unknown as { environmentNode?: object }).environmentNode).toBeDefined();
    expect(lighting.sky.uniform('night')).toBe(1);
  });

  it('puts the shadow light up along the light direction from the player', () => {
    const lighting = addLighting(new Scene());
    lighting.apply(skyAt(9));
    const player = new Object3D();
    player.position.set(10, 0, -5);
    lighting.follow(player);
    const offset = lighting.sun.position.clone().sub(player.position).normalize();
    expect(offset.dot(lighting.state.lightDirection)).toBeCloseTo(1);
    expect(lighting.sun.target.position.equals(player.position)).toBe(true);
  });

  it('keeps the sky dome centred on the camera', () => {
    const lighting = addLighting(new Scene());
    const camera = new PerspectiveCamera();
    camera.position.set(40, 2, 7);
    lighting.frame(camera);
    expect(lighting.sky.mesh.position.equals(camera.position)).toBe(true);
    expect(lighting.sky.mesh.frustumCulled).toBe(false);
  });
});
