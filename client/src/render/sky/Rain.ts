import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  Vector3,
  type Camera,
} from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import {
  Fn,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  float,
  mix,
  positionGeometry,
  smoothstep,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { LightGrid } from '../LightGrid';
import { indoorsAt } from '../rooms';
import { SKY } from '../skyLight';
import { noMotion } from '../noMotion';

/** The box of rain around you (m): its sides and its height. */
const BOX = 34;
const HIGH = 18;
/** Metres a second, and how long the eye sees one drop as a line (s). */
const FALL = 13;
const SHUTTER = 0.045;
/** Which way it blows (m/s). */
const WIND = { x: 2.6, z: 1.1 };
/** How wide a drop is, and one dot of the screen a metre away (m): thinner lines would flicker. */
const WIDE = 0.0045;
const DOT = 0.0011;

/** Splashes there can be at a time, how long one lasts (s), and how many a second in a downpour. */
const SPLASHES = 512;
const SPLASH_LIFE = 0.26;
const SPLASH_RATE = 1700;
/** How far off you still see them (m). */
const SPLASH_RANGE = 15;
/** Half the width of the square one is drawn on (m). */
const SPLASH_SIZE = 0.05;

/** The colour of water in the air: the sky's, and that of the lamps near it. */
const waterAt = (p: Node<'vec3'>, grid?: LightGrid): Node<'vec3'> => {
  const sky = mix(SKY.horizon, SKY.zenith, 0.4).mul(1.25).add(0.004);
  return grid ? sky.add(grid.lightAt(p).mul(0.055)) : sky;
};

const instanced = (square: PlaneGeometry): InstancedBufferGeometry => {
  const g = new InstancedBufferGeometry();
  g.setIndex(square.index);
  g.setAttribute('position', square.getAttribute('position'));
  g.setAttribute('uv', square.getAttribute('uv'));
  g.instanceCount = 0;
  return g;
};

function waterMaterial(name: string): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ name, transparent: true, depthWrite: false, fog: false });
  // Leaves the motion of what is behind it alone (see noMotion).
  m.mrtNode = noMotion();
  return m;
}

/** Falling drops: thin squares that hang still in the world while you walk through them. */
export class RainDrops {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
  private readonly clock = uniform(0);
  private readonly amount = uniform(0);

  constructor(
    private readonly most: number,
    grid?: LightGrid,
  ) {
    const geometry = instanced(new PlaneGeometry(1, 1));
    // A fixed scatter: it only has to look even.
    let seed = 12345;
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const seeds = new Float32Array(most * 4).map(() => rnd());
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
    const material = waterMaterial('rain');
    const own = attribute<'vec4'>('aSeed', 'vec4');
    const speed = own.w.mul(4).add(FALL);
    const box = vec3(BOX, HIGH, BOX);
    const moved = vec3(WIND.x, speed.negate(), WIND.z).mul(this.clock);
    const middle = own.xyz
      .add(moved.sub(cameraPosition).div(box))
      .fract()
      .sub(0.5)
      .mul(box)
      .add(cameraPosition)
      .toVar();
    const way = vec3(WIND.x, speed.negate(), WIND.z).normalize();
    const to = cameraPosition.sub(middle);
    const away = to.length();
    const side = way.cross(to).normalize();
    const wide = away.mul(DOT).max(WIDE);
    material.positionNode = middle
      .add(way.mul(positionGeometry.y.mul(speed).mul(SHUTTER)))
      .add(side.mul(positionGeometry.x.mul(wide)));
    const seen = varying(
      float(WIDE)
        .div(wide)
        .mul(smoothstep(0.4, 1.6, away))
        .mul(indoorsAt(middle).oneMinus()),
    );
    material.colorNode = varying(waterAt(middle, grid));
    material.opacityNode = seen
      .mul(uv().y.sub(0.5).abs().mul(2).oneMinus().sqrt())
      .mul(this.amount);
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = 'rain';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
  }

  /** `rain` 0 to 1, `time` in seconds. */
  update(rain: number, time: number): void {
    this.mesh.visible = this.most > 0 && rain > 0.02;
    this.mesh.geometry.instanceCount = Math.ceil(this.most * rain);
    this.amount.value = 0.45 + 0.3 * rain;
    this.clock.value = time;
  }
}

/** The height of the first thing below (x, y, z), if there is one. */
export type Below = (x: number, y: number, z: number) => number | undefined;

/**
 * Where drops land near you: little crowns of water that jump up and are gone.
 * Pattern: Object Pool — Why: seventeen hundred a second; the oldest gives its place to the next.
 */
export class Splashes {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
  private readonly clock = uniform(0);
  /** Place and the second it began. */
  private readonly data = new Float32Array(SPLASHES * 4).fill(-100);
  private readonly attribute = new InstancedBufferAttribute(this.data, 4);
  private readonly forward = new Vector3();
  private next = 0;
  private owed = 0;

  constructor(
    private readonly below: Below,
    grid?: LightGrid,
  ) {
    const geometry = instanced(new PlaneGeometry(2, 2));
    this.attribute.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aSplash', this.attribute);
    geometry.instanceCount = SPLASHES;
    const material = waterMaterial('splashes');
    const own = attribute<'vec4'>('aSplash', 'vec4');
    const age = varying(this.clock.sub(own.w).div(SPLASH_LIFE));
    const size = this.clock
      .sub(own.w)
      .lessThan(SPLASH_LIFE)
      .select(own.x.mul(7.3).fract().mul(0.9).add(0.45).mul(SPLASH_SIZE), 0);
    // Upright squares that turn to face you.
    const right = vec3(cameraViewMatrix.transpose().mul(vec4(1, 0, 0, 0)).xyz);
    material.positionNode = own.xyz
      .add(right.mul(positionGeometry.x.mul(size)))
      .add(vec3(0, positionGeometry.y.add(0.9).mul(size), 0));
    material.colorNode = varying(waterAt(own.xyz, grid).mul(1.5));
    material.opacityNode = Fn(() => {
      const at = uv().sub(0.5).mul(2).add(vec2(0, 0.9)).toVar();
      const sum = float(0).toVar();
      // No two alike: some lean, some jump higher.
      const lean = varying(own.z.mul(11.7).fract().sub(0.5));
      const jump = varying(own.x.mul(23.1).fract().mul(0.7).add(0.5));
      // Drops thrown up and out, each on its own arc.
      for (const [x, up, bend] of [
        [-0.7, 1.5, 0.5],
        [-0.25, 2.8, -0.8],
        [0.3, 2.2, 1.1],
        [0.75, 1.3, -0.4],
      ] as const) {
        const high = jump.add(lean.mul(bend)).mul(up);
        const drop = vec2(age.mul(lean.mul(bend).add(x)), age.sub(age.mul(age)).mul(high).mul(1.7));
        sum.addAssign(smoothstep(0.02, 0.17, at.sub(drop).mul(vec2(1, 0.6)).length()).oneMinus());
      }
      // The ring it leaves on the ground.
      const ring = at.mul(vec2(1, 3.4)).length().sub(age.mul(0.8)).abs();
      sum.addAssign(smoothstep(0.02, 0.12, ring).oneMinus().mul(0.5));
      return sum.min(1).mul(age.oneMinus().max(0)).mul(0.42);
    })();
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = 'splashes';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
  }

  update(rain: number, time: number, dt: number, camera: Camera): void {
    this.mesh.visible = rain > 0.02;
    this.clock.value = time;
    if (!this.mesh.visible) return;
    camera.getWorldDirection(this.forward);
    const ahead = Math.atan2(this.forward.z, this.forward.x);
    const { x, y, z } = camera.position;
    this.owed = Math.min(60, this.owed + SPLASH_RATE * rain * dt);
    for (; this.owed >= 1; this.owed--) {
      const angle = ahead + (Math.random() - 0.5) * 2;
      const far = 1 + Math.random() * (SPLASH_RANGE - 1);
      const px = x + Math.cos(angle) * far;
      const pz = z + Math.sin(angle) * far;
      // From above your head: under a roof the drops land on the roof.
      const py = this.below(px, y + 14, pz);
      if (py === undefined) continue;
      this.data[this.next * 4] = px;
      this.data[this.next * 4 + 1] = py;
      this.data[this.next * 4 + 2] = pz;
      this.data[this.next * 4 + 3] = time;
      this.next = (this.next + 1) % SPLASHES;
    }
    this.attribute.needsUpdate = true;
  }

  /** Splashes to be seen at `time` (for tests). */
  alive(time: number): number {
    let n = 0;
    for (let i = 0; i < SPLASHES; i++) if (time - (this.data[i * 4 + 3] ?? 0) < SPLASH_LIFE) n++;
    return n;
  }
}
