import {
  AdditiveBlending,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  PlaneGeometry,
  type Scene,
} from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  mrt,
  positionGeometry,
  smoothstep,
  varying,
  vec4,
} from 'three/tsl';
import { glowOf } from './Puffs';

export interface Spark {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly life: number;
  /** Half its width (m). */
  readonly thick?: number;
}

const GRAVITY = 11;
/** What the air takes of the speed (1/s), and what is left after touching the road. */
const DRAG = 1.1;
const BOUNCE = 0.38;
/** A streak is as long as the way it goes in this time (s), about what an eye sees at once. */
const TRAIL = 0.03;
const STRIDE = 8;

/**
 * Glowing splinters that fly in bows, bounce off the road and burn out (62.1): each a streak along
 * the way it flies, in one draw call.
 * Pattern: Object Pool — see Puffs.
 */
export class Sparks {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
  private readonly own: InstancedInterleavedBuffer;
  /** Per spark: place, speed, age, life, thickness, the floor under it. */
  private readonly facts: Float32Array;
  private next = 0;
  private live = 0;

  constructor(
    scene: Scene,
    private readonly capacity = 500,
  ) {
    this.facts = new Float32Array(capacity * 10);
    this.own = new InstancedInterleavedBuffer(new Float32Array(capacity * STRIDE), STRIDE);
    this.own.setUsage(DynamicDrawUsage);
    const square = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(square.index);
    geometry.setAttribute('position', square.getAttribute('position'));
    geometry.setAttribute('aAt', new InterleavedBufferAttribute(this.own, 4, 0));
    geometry.setAttribute('aWay', new InterleavedBufferAttribute(this.own, 4, 4));
    geometry.instanceCount = 0;
    const m = new MeshBasicNodeMaterial({
      name: 'sparks',
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: AdditiveBlending,
      side: 2,
    });
    m.mrtNode = mrt({ velocity: vec4(0) });
    const at = attribute<'vec4'>('aAt', 'vec4');
    const way = attribute<'vec4'>('aWay', 'vec4');
    const along = way.xyz.normalize();
    const away = at.xyz.sub(cameraPosition).toVar();
    const across = along.cross(away.normalize()).normalize();
    // Never thinner than about a dot, however far.
    const thick = at.w.max(away.length().mul(0.0011));
    m.positionNode = at.xyz.add(across.mul(positionGeometry.x.mul(thick))).add(
      along.mul(
        positionGeometry.y.mul(
          way.xyz
            .length()
            .mul(TRAIL / 2)
            .max(thick),
        ),
      ),
    );
    const flat = varying(positionGeometry.xy);
    m.colorNode = glowOf(varying(way.w)).mul(1.6);
    m.opacityNode = smoothstep(0.1, 1, flat.x.abs())
      .oneMinus()
      .mul(smoothstep(0.4, 1, flat.y.abs()).oneMinus())
      .mul(varying(smoothstep(0, 0.35, way.w)));
    this.mesh = new Mesh(geometry, m);
    this.mesh.name = 'sparks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  get count(): number {
    return this.live;
  }

  /** `floor` is the height it bounces at. */
  add(s: Spark, floor: number): void {
    this.facts.set(
      [s.x, s.y, s.z, s.vx, s.vy, s.vz, 0, s.life, s.thick ?? 0.006, floor],
      this.next * 10,
    );
    this.next = (this.next + 1) % this.capacity;
  }

  update(dt: number): void {
    const { facts: f } = this;
    const out = this.own.array as Float32Array;
    const slower = Math.exp(-DRAG * dt);
    let live = 0;
    for (let i = 0; i < this.capacity; i++) {
      const o = i * 10;
      const life = f[o + 7] as number;
      if (life === 0) continue;
      const age = (f[o + 6] as number) + dt;
      f[o + 6] = age;
      if (age >= life) {
        f[o + 7] = 0;
        continue;
      }
      f[o + 4] = (f[o + 4] as number) - GRAVITY * dt;
      const w = live++ * STRIDE;
      for (let a = 0; a < 3; a++) {
        const v = (f[o + 3 + a] as number) * slower;
        f[o + 3 + a] = v;
        out[w + a] = f[o + a] = (f[o + a] as number) + v * dt;
      }
      const floor = (f[o + 9] as number) + 0.01;
      if ((f[o + 1] as number) < floor && (f[o + 4] as number) < 0) {
        out[w + 1] = f[o + 1] = floor;
        for (let a = 0; a < 3; a++) f[o + 3 + a] = (f[o + 3 + a] as number) * BOUNCE;
        f[o + 4] = -(f[o + 4] as number);
      }
      out[w + 3] = f[o + 8] as number;
      out[w + 4] = f[o + 3] as number;
      out[w + 5] = f[o + 4] as number;
      out[w + 6] = f[o + 5] as number;
      // White-hot at first, then yellow, orange and dark.
      out[w + 7] = 1.5 * (1 - age / life);
    }
    this.live = live;
    this.mesh.visible = live > 0;
    this.mesh.geometry.instanceCount = live;
    if (live === 0) return;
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
