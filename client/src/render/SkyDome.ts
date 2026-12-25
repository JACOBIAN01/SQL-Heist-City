import { BackSide, Mesh, SphereGeometry, type Camera } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { Fn, If, exp, mix, positionLocal, smoothstep, time, vec2, vec3, vec4 } from 'three/tsl';
import type { SkyState } from './dayNight';
import { skyThrough } from './haze';
import { withClouds } from './sky/Clouds';
import { SKY, skyBehind } from './skyLight';

/** Drawn first and leaving no depth, so everything else is in front of it at any size. */
const RADIUS = 200;
/** How much brighter than the light around it the sun's disc is. */
const SUN = 12;
/** Half the moon's width (rad): twice the real one, as in films. */
const MOON = 0.0095;

/** Four numbers from 0 to 1 that belong to a square of the sky. */
const chances = Fn(([at]: [Node<'vec3'>]) => {
  const p = vec4(at.xyz, at.x.add(at.z))
    .mul(vec4(0.1031, 0.103, 0.0973, 0.1099))
    .fract()
    .toVar();
  p.addAssign(p.dot(p.wzxy.add(33.33)));
  return p.xxyz.add(p.yzzw).mul(p.zywx).fract();
});

/** Squares across one side of the sky; each may hold a star. */
const STARS = 95;

/**
 * Stars: small round lights of many sizes and shades, each at its own place in its square, that
 * twinkle near the horizon.
 */
const stars = Fn(([dir]: [Node<'vec3'>]) => {
  const size = dir.abs().toVar();
  const most = size.x.max(size.y).max(size.z);
  const side = most
    .equal(size.y)
    .select(0, most.equal(size.x).select(dir.x.sign().add(3), dir.z.sign().add(7)));
  const flat = most
    .equal(size.y)
    .select(dir.xz.div(size.y), most.equal(size.x).select(dir.zy.div(size.x), dir.xy.div(size.z)));
  const at = flat.mul(STARS).toVar();
  const square = at.floor();
  const chance = chances(vec3(square, side)).toVar();
  const from = at.fract().sub(chance.xy.mul(0.7).add(0.15)).length();
  const bright = chance.z.pow(14).mul(5).add(0.12);
  const wide = chance.z.pow(20).mul(0.075).add(0.052);
  const shows = chance.w.greaterThan(0.55).select(1, 0);
  const twinkle = time.mul(chance.x.mul(5).add(3)).add(chance.y.mul(50)).sin();
  const still = smoothstep(0, 0.6, dir.y);
  const light = smoothstep(wide.mul(0.35), wide, from)
    .oneMinus()
    .mul(bright)
    .mul(shows)
    .mul(twinkle.mul(still.oneMinus()).mul(0.45).add(0.8));
  const shade = mix(vec3(1, 0.78, 0.6), vec3(0.72, 0.84, 1), chance.y);
  return shade.mul(light);
});

/** The moon: a lit ball with its dark seas, half turned away from the sun. */
const moon = Fn(([dir, toMoon]: [Node<'vec3'>, Node<'vec3'>]) => {
  const side = toMoon.cross(vec3(0, 1, 0)).normalize();
  const up = side.cross(toMoon);
  const at = vec2(dir.dot(side), dir.dot(up)).div(MOON).toVar();
  const r2 = at.dot(at).toVar();
  const front = dir.dot(toMoon).greaterThan(0);
  const ball = vec3(at, r2.oneMinus().max(0).sqrt());
  const lit = smoothstep(-0.1, 0.45, ball.dot(vec3(0.55, 0.25, 0.8).normalize()));
  const seas = at.x
    .mul(4.1)
    .add(at.y.mul(2.3).sin().mul(1.6))
    .sin()
    .mul(at.y.mul(5.2).add(at.x.mul(3.1).cos().mul(1.3)).sin())
    .smoothstep(-0.2, 0.6);
  const disc = smoothstep(0.93, 1, r2).oneMinus();
  const halo = exp(r2.sqrt().mul(-0.42)).mul(0.055);
  return front.select(
    vec3(1, 0.96, 0.88).mul(disc.mul(lit).mul(seas.mul(-0.4).add(1)).mul(1.5).add(halo)),
    vec3(0),
  );
});

const skyColour = Fn(() => {
  const { sunDirection, night, glow } = SKY;
  const dir = positionLocal.normalize().toVar();
  const colour = skyBehind(dir).toVar();
  const toSun = dir.dot(sunDirection);
  // The sun is far brighter than the screen can show: the glow around it says so.
  colour.addAssign(
    glow
      .mul(smoothstep(0.9993, 0.9997, toSun))
      .mul(night.oneMinus())
      .mul(SUN),
  );
  If(night.greaterThan(0.01).and(dir.y.greaterThan(-0.02)), () => {
    const high = smoothstep(0.02, 0.25, dir.y);
    colour.addAssign(stars(dir).mul(high).mul(night));
    // The moon stands opposite the sun.
    colour.addAssign(moon(dir, sunDirection.negate()).mul(night));
  });
  // Fog stands before all of it.
  return mix(skyBehind(dir), withClouds(colour, dir), skyThrough(dir));
});

/**
 * The sky around the camera: horizon to zenith colours, a sun disc by day, the moon and stars by
 * night, clouds before all of them. One draw call, unaffected by fog.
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
