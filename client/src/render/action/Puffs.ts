import {
  CustomBlending,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  type Scene,
  type Texture,
} from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import {
  Fn,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  mix,
  positionGeometry,
  positionView,
  screenUV,
  smoothstep,
  texture,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { LightGrid } from '../LightGrid';
import { SKY } from '../skyLight';
import { cloudStuff } from '../sky/Clouds';
import { noMotion } from '../noMotion';

/** One puff of smoke or dust, or one lick of fire, as it is let go. Metres, seconds, m/s. */
export interface Puff {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  /** Seconds it lives. */
  readonly life: number;
  /** Across, when it starts, and how much wider it is in the end (×). */
  readonly size: number;
  readonly grow: number;
  /** What it is made of, 0xrrggbb. */
  readonly color: number;
  /** How much it hides, 0 to 1. */
  readonly alpha: number;
  /** How hot it starts: 0 smoke, 1 a flame, more a fireball. */
  readonly heat?: number;
  /** Seconds in which it cools to a third. */
  readonly cools?: number;
  /** How much of its speed the air takes in a second (1/s). */
  readonly drag?: number;
  /** Upward pull (m/s²): hot air rises. */
  readonly lift?: number;
}

/** What the renderer around may have: without it smoke is simply lit by the sky. */
export interface Around {
  readonly grid?: LightGrid | undefined;
  /** How far away each dot of the last frame was (m), for smoke that ends softly at a wall. */
  readonly distances?: Texture | undefined;
}

/** Numbers per puff for the graphics card. */
const OWN = { aAt: 0, aLook: 4, aState: 8 } as const;
const STRIDE = 12;
/** Numbers per puff that stay here. */
const FACTS = 14;
const enum F {
  X,
  Y,
  Z,
  VX,
  VY,
  VZ,
  Age,
  Life,
  Size,
  Grow,
  Alpha,
  Heat,
  Cools,
  Seed,
}

/**
 * Smoke, dust and fire (62.1), all in one draw call. Each puff is a square that faces you with a
 * ball of noise on it: the sun lights the side towards it, the lamps and fires of the street light
 * it at night, it breaks up as it thins out, and what is hot glows out of the dark.
 * Pattern: Object Pool — Why: a burning car lets go of dozens a second; a fixed set of typed arrays,
 * oldest reused first, means no garbage and a known worst case however wild the street gets.
 */
export class Puffs {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
  private readonly own: InstancedInterleavedBuffer;
  private readonly facts: Float32Array;
  private readonly colours: Float32Array;
  private readonly drags: Float32Array;
  private readonly lifts: Float32Array;
  private readonly order: Uint16Array;
  private readonly away: Float32Array;
  private next = 0;
  private live = 0;

  constructor(
    scene: Scene,
    private readonly capacity = 900,
    around: Around = {},
  ) {
    this.facts = new Float32Array(capacity * FACTS);
    this.colours = new Float32Array(capacity * 3);
    this.drags = new Float32Array(capacity);
    this.lifts = new Float32Array(capacity);
    this.order = new Uint16Array(capacity);
    this.away = new Float32Array(capacity);
    this.own = new InstancedInterleavedBuffer(new Float32Array(capacity * STRIDE), STRIDE);
    this.own.setUsage(DynamicDrawUsage);
    const square = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(square.index);
    geometry.setAttribute('position', square.getAttribute('position'));
    for (const [name, offset] of Object.entries(OWN))
      geometry.setAttribute(name, new InterleavedBufferAttribute(this.own, 4, offset));
    geometry.instanceCount = 0;
    this.mesh = new Mesh(geometry, puffMaterial(around));
    this.mesh.name = 'puffs';
    this.mesh.frustumCulled = false; // they are all over the street
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** How many are in the air. */
  get count(): number {
    return this.live;
  }

  add(p: Puff): void {
    const i = this.next;
    this.next = (i + 1) % this.capacity;
    const f = this.facts;
    const o = i * FACTS;
    f[o + F.X] = p.x;
    f[o + F.Y] = p.y;
    f[o + F.Z] = p.z;
    f[o + F.VX] = p.vx;
    f[o + F.VY] = p.vy;
    f[o + F.VZ] = p.vz;
    f[o + F.Age] = 0;
    f[o + F.Life] = p.life;
    f[o + F.Size] = p.size / 2;
    f[o + F.Grow] = p.grow;
    f[o + F.Alpha] = p.alpha;
    f[o + F.Heat] = p.heat ?? 0;
    f[o + F.Cools] = p.cools ?? 1;
    f[o + F.Seed] = (i * 0.618034) % 1;
    this.drags[i] = p.drag ?? 0;
    this.lifts[i] = p.lift ?? 0;
    // The eye's scale to light's own.
    for (let c = 0; c < 3; c++)
      this.colours[i * 3 + c] = (((p.color >> (16 - 8 * c)) & 255) / 255) ** 2.2;
  }

  /** `eye` is the camera: what is far is drawn first. */
  update(dt: number, eye?: { readonly x: number; readonly y: number; readonly z: number }): void {
    const { facts: f, order, away, drags, lifts } = this;
    let live = 0;
    for (let i = 0; i < this.capacity; i++) {
      const o = i * FACTS;
      const life = f[o + F.Life] as number;
      if (life === 0) continue;
      const age = (f[o + F.Age] as number) + dt;
      f[o + F.Age] = age;
      if (age >= life) {
        f[o + F.Life] = 0;
        continue;
      }
      const slower = Math.exp(-(drags[i] as number) * dt);
      f[o + F.VY] = (f[o + F.VY] as number) + (lifts[i] as number) * dt;
      for (let a = 0; a < 3; a++) {
        const v = (f[o + F.VX + a] as number) * slower;
        f[o + F.VX + a] = v;
        f[o + a] = (f[o + a] as number) + v * dt;
      }
      order[live++] = i;
      if (eye) {
        const [dx, dy, dz] = [
          (f[o] as number) - eye.x,
          (f[o + 1] as number) - eye.y,
          (f[o + 2] as number) - eye.z,
        ];
        away[i] = dx * dx + dy * dy + dz * dz;
      }
    }
    this.live = live;
    this.mesh.visible = live > 0;
    this.mesh.geometry.instanceCount = live;
    if (live === 0) return;
    if (eye) order.subarray(0, live).sort((a, b) => (away[b] as number) - (away[a] as number));
    this.write(live);
  }

  private write(live: number): void {
    const { facts: f, colours, order } = this;
    const out = this.own.array as Float32Array;
    for (let n = 0; n < live; n++) {
      const i = order[n] as number;
      const o = i * FACTS;
      const w = n * STRIDE;
      const age = f[o + F.Age] as number;
      const t = age / (f[o + F.Life] as number);
      out[w] = f[o + F.X] as number;
      out[w + 1] = f[o + F.Y] as number;
      out[w + 2] = f[o + F.Z] as number;
      // It swells at once and then ever slower, as smoke does.
      out[w + 3] = (f[o + F.Size] as number) * (1 + (f[o + F.Grow] as number) * Math.sqrt(t));
      out[w + 4] = colours[i * 3] as number;
      out[w + 5] = colours[i * 3 + 1] as number;
      out[w + 6] = colours[i * 3 + 2] as number;
      out[w + 7] = f[o + F.Alpha] as number;
      out[w + 8] = f[o + F.Seed] as number;
      out[w + 9] = t;
      out[w + 10] = (f[o + F.Heat] as number) * Math.exp((-1.1 * age) / (f[o + F.Cools] as number));
      out[w + 11] = age;
    }
    this.own.clearUpdateRanges();
    this.own.addUpdateRange(0, live * STRIDE);
    this.own.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** One repeat of the noise is this many puffs wide. */
const NOISE = 0.3;
/** How far towards the sun the shader looks for more smoke (of the noise). */
const TOWARDS = 0.05;

type Vec3 = Node<'vec3'>;
type Float = Node<'float'>;

/** What something this hot shines with: dark red, orange, yellow, nearly white. */
export const glowOf = (heat: Float): Vec3 =>
  vec3(
    smoothstep(0.05, 0.5, heat).mul(2.2),
    smoothstep(0.08, 0.95, heat).mul(1.15),
    smoothstep(0.45, 1.5, heat).mul(0.75),
  ).mul(heat.mul(heat).mul(5).add(0.3));

function puffMaterial({ grid, distances }: Around): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({
    name: 'puffs',
    transparent: true,
    depthWrite: false,
    fog: false,
    // What it hides and what it shines are told apart, so that fire and smoke can be one thing.
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const at = attribute<'vec4'>('aAt', 'vec4');
  const look = varying(attribute<'vec4'>('aLook', 'vec4'));
  const state = attribute<'vec4'>('aState', 'vec4');
  const own = varying(state);
  const [seed, t, heat, age] = [own.x, own.y, own.z, own.w];

  const world = cameraViewMatrix.transpose();
  const right = world.mul(vec4(1, 0, 0, 0)).xyz;
  const up = world.mul(vec4(0, 1, 0, 0)).xyz;
  m.positionNode = at.xyz
    .add(vec3(right).mul(positionGeometry.x.mul(at.w)))
    .add(vec3(up).mul(positionGeometry.y.mul(at.w)));

  // Smoke lets most light through; in the middle of a fire it does not get ever brighter.
  const falls = grid ? grid.lightAt(at.xyz).mul(0.11).toVar() : vec3(0);
  const lamps = varying(falls.div(falls.r.max(falls.g).max(falls.b).mul(0.7).add(1)));
  const away = varying(at.xyz.sub(cameraPosition).length());
  /** Where the sun is, as you see it: x to your right, y up, z towards you. */
  const sun = varying(cameraViewMatrix.mul(vec4(SKY.sunDirection, 0)).xyz);

  // The engine's own way to a colour is not used: this goes out, already mixed with what it hides.
  m.outputNode = Fn(() => {
    // Each is turned its own way.
    const angle = seed.mul(6.283).add(seed.sub(0.5).mul(age).mul(0.5));
    const [s, c] = [angle.sin(), angle.cos()];
    const flat = varying(positionGeometry.xy).toVar();
    const r2 = flat.dot(flat).toVar();
    // The corners of the square, a fifth of it, never show anything.
    r2.greaterThan(0.97).discard();
    const turned = vec2(flat.x.mul(c).sub(flat.y.mul(s)), flat.x.mul(s).add(flat.y.mul(c)));
    const within = vec3(
      turned.add(vec2(seed.mul(7.3), seed.mul(3.7))),
      seed.mul(5.1).add(age.mul(0.16)),
    )
      .mul(NOISE)
      .toVar();
    const sunTurned = vec3(sun.x.mul(c).sub(sun.y.mul(s)), sun.x.mul(s).add(sun.y.mul(c)), sun.z);
    const rough = cloudStuff(within)
      .mul(0.62)
      .add(cloudStuff(within.mul(2.7)).mul(0.38))
      .toVar();
    // Round and thick in the middle; it is eaten away from the edge inwards as it ages.
    const ball = r2.oneMinus().max(0).toVar();
    const thick = ball
      .mul(1.5)
      .add(rough.sub(0.36).mul(1.9))
      .sub(t.mul(t).mul(1.15))
      .sub(0.18)
      .mul(smoothstep(0, 0.22, ball))
      .clamp(0, 1)
      .toVar();
    // Nor do the gaps in a torn cloud: a blast is a hundred of these behind each other.
    thick.lessThan(0.004).discard();
    const fresh = smoothstep(0, 0.06, t).max(smoothstep(0.2, 0.6, heat));
    let seen: Float = fresh.mul(smoothstep(0, 0.35, t.oneMinus())).mul(smoothstep(0.3, 1.6, away));
    if (distances) {
      const behind = texture(distances, screenUV).r.add(positionView.z);
      seen = seen.mul(smoothstep(0, varying(at.w).mul(1.1).min(2), behind));
    }
    const hides = thick.mul(look.w).mul(seen).toVar();
    const sunward = cloudStuff(within.add(sunTurned.mul(TOWARDS)));

    // The side towards the sun is bright, what lies behind more smoke is not.
    const bulge = vec3(flat, ball.sqrt());
    const facing = bulge.dot(sun).mul(0.5).add(0.5);
    const lit = facing
      .mul(facing)
      .mul(0.75)
      .add(rough.sub(sunward).mul(2.6))
      .add(rough.sub(0.36).mul(0.7))
      .add(0.1)
      .clamp(0, 1.2);
    const day = SKY.night.oneMinus();
    const sunlight = SKY.glow.mul(lit).mul(day.mul(1.5).add(0.05));
    const above = flat.y.mul(0.3).add(0.7).mul(rough.mul(1.3).add(0.5));
    const sky = mix(SKY.horizon, SKY.zenith, 0.35).mul(above).mul(0.95);
    const colour = look.rgb.mul(sunlight.add(sky).add(lamps));

    // Hottest inside. As it cools, black smoke shows between the last bright tongues of it.
    const tongues = smoothstep(0.16, 0.62, rough.add(heat.sub(0.55).max(0).mul(0.4)));
    const hot = heat.mul(thick.mul(0.4).add(0.6)).mul(tongues.mul(1.25)).toVar();
    const shines = glowOf(hot)
      .mul(smoothstep(0.02, 0.4, thick))
      .mul(seen)
      // By night the eye is opened wide, and a fire would be nothing but white.
      .mul(mix(1, 0.3, SKY.night));
    return vec4(colour.mul(hides).add(shines), hides);
  })();
  m.mrtNode = noMotion(m.outputNode as Node<'vec4'>);
  return m;
}
