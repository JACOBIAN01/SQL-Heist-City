import {
  DirectionalLight,
  Fog,
  Vector3,
  type Camera,
  type DirectionalLightShadow,
  type Object3D,
  type Scene,
} from 'three';
import type { Node } from 'three/webgpu';
import { skyAt, type SkyState } from './dayNight';
import { SkyDome } from './SkyDome';
import { skyEnvironment } from './skyLight';
import { SunShadows } from './SunShadows';

/** How far from the player the light sits, along its direction. */
const LIGHT_DISTANCE = 60;
/** The hour a scene shows until something sets it. */
const DEFAULT_HOUR = 11;

/** Three.js reads this from a scene; its types do not say so. */
type Lit = Scene & { environmentNode: Node };
type Shadowed = DirectionalLightShadow & { shadowNode: Node };

export interface Lighting {
  readonly sun: DirectionalLight;
  readonly sky: SkyDome;
  /** The state last applied (for HUD clocks and tests). */
  readonly state: SkyState;
  /** Keeps the shadows around the player. */
  follow(target: Object3D): void;
  /** Sets light, fog and sky for a time of day. */
  apply(state: SkyState): void;
  /** Keeps the sky dome around the camera; call every frame. */
  frame(camera: Camera): void;
}

/**
 * One dynamic light with shadows near the player (the sun by day, the moon
 * by night), the sky as the light in the shade, fog matched to the horizon and a sky dome
 * (frontend.md rendering approach).
 */
export function addLighting(scene: Scene): Lighting {
  scene.fog = new Fog(0xffffff, 60, 170);
  (scene as Lit).environmentNode = skyEnvironment();

  const sun = new DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  const shadows = new SunShadows(sun);
  (sun.shadow as Shadowed).shadowNode = shadows;
  scene.add(sun, sun.target);

  const sky = new SkyDome();
  scene.add(sky.mesh);
  const toLight = new Vector3();
  let state = skyAt(DEFAULT_HOUR);

  const lighting: Lighting = {
    sun,
    sky,
    get state() {
      return state;
    },
    follow(target) {
      sun.target.position.copy(target.position);
      toLight.copy(state.lightDirection).multiplyScalar(LIGHT_DISTANCE);
      sun.position.copy(target.position).add(toLight);
      shadows.follow(target.position, state.lightDirection);
    },
    apply(next) {
      state = next;
      sun.color.copy(next.lightColor);
      sun.intensity = next.lightIntensity;
      // Fog fades into the horizon, so far buildings melt into the sky at any hour.
      const fog = scene.fog as Fog;
      fog.color.copy(next.horizon);
      fog.near = next.fogNear;
      fog.far = next.fogFar;
      sky.apply(next);
    },
    frame(camera) {
      sky.follow(camera);
    },
  };
  lighting.apply(state);
  return lighting;
}
