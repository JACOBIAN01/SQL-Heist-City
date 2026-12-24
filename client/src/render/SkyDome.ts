import { BackSide, Mesh, SphereGeometry, type Camera } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { Fn, float, mix, positionLocal, smoothstep, step, vec3 } from 'three/tsl';
import type { SkyState } from './dayNight';
import { SKY, skyRadiance } from './skyLight';

/** Inside the camera's far plane, outside everything the haze leaves visible. */
const RADIUS = 200;
/** How much brighter than the light around it the sun's disc is. */
const SUN = 12;

const hash = Fn(([at]: [Node<'vec3'>]) => {
  const p = at.mul(0.3183099).add(0.1).fract().mul(17).toVar();
  return p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)).fract();
});

const skyColour = Fn(() => {
  const { horizon, sunDirection, night, glow } = SKY;
  const dir = positionLocal.normalize().toVar();
  const up = dir.y.clamp(0, 1);
  // Below the horizon (seen past rooftops at the city edge) it stays the haze, not the ground.
  const colour = mix(horizon, skyRadiance(dir, float(0)), smoothstep(0, 0.03, dir.y)).toVar();
  const toSun = dir.dot(sunDirection);
  // The sun is far brighter than the screen can show: the glow around it says so.
  colour.addAssign(
    glow
      .mul(smoothstep(0.9993, 0.9997, toSun))
      .mul(night.oneMinus())
      .mul(SUN),
  );
  // Moon opposite the sun, and stars, at night.
  colour.addAssign(
    vec3(0.75, 0.8, 0.95)
      .mul(smoothstep(0.9995, 0.9998, toSun.negate()))
      .mul(night),
  );
  const star = step(0.9975, hash(dir.mul(220).floor())).mul(up);
  colour.addAssign(star.mul(night).mul(0.9));
  return colour;
});

/**
 * A gradient sky around the camera: horizon to zenith colours, a sun disc by
 * day, the moon and stars by night. One draw call, unaffected by fog.
 */
export class SkyDome {
  readonly mesh: Mesh;

  constructor() {
    const material = new MeshBasicNodeMaterial({
      name: 'sky',
      side: BackSide,
      depthWrite: false,
      fog: false,
    });
    material.colorNode = skyColour();
    this.mesh = new Mesh(new SphereGeometry(RADIUS, 32, 16), material);
    this.mesh.name = 'sky-dome';
    this.mesh.frustumCulled = false;
    // Drawn first, behind everything.
    this.mesh.renderOrder = -1;
  }

  apply(state: SkyState): void {
    SKY.zenith.value.copy(state.zenith);
    SKY.horizon.value.copy(state.horizon);
    SKY.ground.value.copy(state.groundColor);
    SKY.glow.value.copy(state.lightColor);
    SKY.sunDirection.value.copy(state.sunDirection);
    SKY.night.value = state.night;
    SKY.strength.value = state.skyLight;
  }

  /** How strongly the sky lights the scene; the weather changes it. */
  setStrength(strength: number): void {
    SKY.strength.value = strength;
  }

  /** Keeps the sky centred on the camera, so it is always at the same apparent distance. */
  follow(camera: Camera): void {
    this.mesh.position.copy(camera.position);
  }

  /** What the sky is drawn with now; the weather greys the colours in place. */
  uniform<K extends keyof typeof SKY>(name: K): (typeof SKY)[K]['value'] {
    return SKY[name].value;
  }
}
