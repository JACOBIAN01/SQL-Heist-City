import { BackSide, Color, Mesh, SphereGeometry, Vector3, type Camera } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { Fn, mix, positionLocal, smoothstep, step, uniform, vec3 } from 'three/tsl';
import type { SkyState } from './dayNight';

/** Inside the camera's far plane (220 m), outside everything the fog leaves visible. */
const RADIUS = 200;

const zenith = uniform(new Color());
const horizon = uniform(new Color());
const sunDirection = uniform(new Vector3(0, 1, 0));
const night = uniform(0);
const UNIFORMS = { zenith, horizon, sunDirection, night };

const hash = Fn(([at]: [Node<'vec3'>]) => {
  const p = at.mul(0.3183099).add(0.1).fract().mul(17).toVar();
  return p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)).fract();
});

const skyColour = Fn(() => {
  const dir = positionLocal.normalize().toVar();
  const up = dir.y.clamp(0, 1);
  const colour = mix(horizon, zenith, up.pow(0.55)).toVar();
  // Below the horizon (seen past rooftops at the city edge) fade to a darker horizon.
  colour.assign(mix(colour, horizon.mul(0.6), dir.y.mul(-4).clamp(0, 1)));
  // Sun: a hard disc and a soft halo, fading out as night falls.
  const toSun = dir.dot(sunDirection);
  const day = night.oneMinus();
  colour.addAssign(
    vec3(1, 0.92, 0.75)
      .mul(smoothstep(0.9993, 0.9997, toSun))
      .mul(day)
      .mul(3),
  );
  colour.addAssign(vec3(1, 0.8, 0.55).mul(toSun.max(0).pow(48)).mul(0.35).mul(day));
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
    zenith.value.copy(state.zenith);
    horizon.value.copy(state.horizon);
    sunDirection.value.copy(state.sunDirection);
    night.value = state.night;
  }

  /** Keeps the sky centred on the camera, so it is always at the same apparent distance. */
  follow(camera: Camera): void {
    this.mesh.position.copy(camera.position);
  }

  /** What the sky is drawn with now; the weather greys the colours in place. */
  uniform<K extends keyof typeof UNIFORMS>(name: K): (typeof UNIFORMS)[K]['value'] {
    return UNIFORMS[name].value;
  }
}
