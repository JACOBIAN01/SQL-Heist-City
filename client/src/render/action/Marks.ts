import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  Vector3,
  type Object3D,
  type Scene,
} from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, float, mix, smoothstep, uv, varying, vec3 } from 'three/tsl';
import { noMotion } from '../noMotion';

/** The shapes a bullet leaves, in the order the shader knows them; `scorch` is what a blast does. */
export const MARK_KINDS = ['crater', 'metal', 'wood', 'glass', 'scorch'] as const;
export type MarkKind = (typeof MARK_KINDS)[number];

export interface Mark {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Out of the surface, unit length. */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly kind: MarkKind;
  /** Half its width (m). */
  readonly size: number;
  /** What is under the skin. */
  readonly fresh: number;
  /** Several marks can go at once by this (see {@link Marks.forget}). */
  readonly on?: string;
  /** Moves along with this. */
  readonly rider?: Object3D;
}

interface Placed {
  on: string | undefined;
  rider: Object3D | undefined;
  /** Where it is on its rider. */
  readonly local: Matrix4;
}

/** Off the surface (m), so the mark does not fight with it. */
const LIFT = 0.004;
const NOTHING = new Matrix4().makeScale(0, 0, 0);

/**
 * Holes in walls, wood, metal and glass, and burnt ground (62.3).
 * Pattern: Object Pool — Why: one draw call for all of them; the oldest is moved to the newest hit.
 */
export class Marks {
  readonly mesh: InstancedMesh;
  private readonly look: InstancedBufferAttribute;
  private readonly placed: Placed[];
  private next = 0;
  private readonly out = new Vector3();
  private readonly up = new Vector3();
  private readonly right = new Vector3();
  private readonly matrix = new Matrix4();
  private readonly colour = new Color();

  constructor(
    scene: Scene,
    private readonly capacity = 320,
    private readonly rng: () => number = Math.random,
  ) {
    this.look = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    const geometry = new PlaneGeometry(2, 2);
    geometry.setAttribute('aMark', this.look);
    this.mesh = new InstancedMesh(geometry, markMaterial(), capacity);
    this.mesh.name = 'marks';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, NOTHING);
      this.mesh.setColorAt(i, this.colour);
    }
    this.mesh.count = 0;
    this.placed = Array.from({ length: capacity }, () => ({
      on: undefined,
      rider: undefined,
      local: new Matrix4(),
    }));
    scene.add(this.mesh);
  }

  add(m: Mark): void {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    this.out.set(m.nx, m.ny, m.nz);
    // On a wall its top is up, for the light in the hole; on the ground it lies anyhow.
    const turn = this.rng() * Math.PI * 2;
    if (Math.abs(m.ny) > 0.8) this.up.set(Math.sin(turn), 0, Math.cos(turn));
    else this.up.set(0, 1, 0);
    this.right.crossVectors(this.up, this.out).normalize();
    this.up.crossVectors(this.out, this.right);
    this.matrix
      .makeBasis(
        this.right.multiplyScalar(m.size),
        this.up.multiplyScalar(m.size),
        this.out.multiplyScalar(m.size),
      )
      .setPosition(m.x + m.nx * LIFT, m.y + m.ny * LIFT, m.z + m.nz * LIFT);
    const p = this.placed[i] as Placed;
    p.on = m.on;
    p.rider = m.rider;
    if (m.rider) p.local.copy(m.rider.matrixWorld).invert().multiply(this.matrix);
    this.mesh.setMatrixAt(i, this.matrix);
    this.mesh.setColorAt(i, this.colour.setHex(m.fresh));
    this.look.setXY(i, MARK_KINDS.indexOf(m.kind), this.rng());
    this.look.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** What they were on is gone: a pane that fell out. */
  forget(on: string): void {
    this.placed.forEach((p, i) => {
      if (p.on === on) this.hide(i, p);
    });
  }

  /** Call once a frame, when what they ride on has been placed. */
  update(): void {
    for (let i = 0; i < this.mesh.count; i++) {
      const p = this.placed[i] as Placed;
      if (!p.rider) continue;
      if (!p.rider.parent) this.hide(i, p);
      else if (p.rider.visible) {
        this.mesh.setMatrixAt(i, this.matrix.multiplyMatrices(p.rider.matrixWorld, p.local));
        this.mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  private hide(i: number, p: Placed): void {
    p.on = p.rider = undefined;
    this.mesh.setMatrixAt(i, NOTHING);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** All the shapes in one shader: drawn from sums, so that no two are the same. */
function markMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({
    name: 'marks',
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const own = varying(attribute<'vec2'>('aMark', 'vec2'));
  const kind = own.x.add(0.5).floor().toVar();
  const seed = own.y.mul(97).toVar();
  // The colour of the instance is multiplied in by three.js.
  const at = uv().mul(2).sub(1).toVar();
  const far = at.length().toVar();
  const turn = at.y.atan(at.x).toVar();
  /** Ragged round the edge, 0 … 1; `n` teeth at least. */
  const ragged = (n: number, s: number) =>
    turn
      .mul(n)
      .add(seed.mul(s))
      .sin()
      .mul(0.5)
      .add(
        turn
          .mul(n * 2 + 1)
          .add(seed.mul(s + 1.7))
          .sin()
          .mul(0.3),
      )
      .add(
        turn
          .mul(n * 5 + 2)
          .sub(seed)
          .sin()
          .mul(0.2),
      )
      .mul(0.5)
      .add(0.5);
  const is = (name: MarkKind) =>
    kind.equal(MARK_KINDS.indexOf(name)).select(float(1), float(0)).toVar();
  const crater = is('crater');
  const metal = is('metal');
  const wood = is('wood');
  const glass = is('glass');
  const scorch = is('scorch');
  /** 1 within `r`, soft over `by`. */
  const within = (d: Node<'float'>, r: Node<'float'> | number, by: number) => {
    const edge = typeof r === 'number' ? float(r) : r;
    return smoothstep(edge.add(by), edge, d);
  };
  /** Thin lines from the middle outwards. */
  const rays = (n: number, thin: number) => {
    const lane = turn
      .div(Math.PI * 2)
      .add(0.5)
      .mul(n)
      .toVar();
    const which = lane.floor().toVar();
    const chance = which.mul(12.9898).add(seed).sin().mul(43758.5453).fract().toVar();
    const bend = far.mul(9).add(which.mul(3)).add(seed).sin().mul(0.05);
    const off = lane.fract().sub(chance.mul(0.6).add(0.2)).add(bend).abs();
    return {
      line: within(off.mul(far), thin, thin),
      reach: chance.mul(0.6).add(0.4),
    };
  };

  // Stone, brick, plaster: a dark hole in a crater of fresh stone with a ragged rim.
  const rim = ragged(3, 1).mul(0.32).add(0.42).toVar();
  const bowl = within(far, rim, 0.08).toVar();
  const deep = within(far, 0.17, 0.09).toVar();
  const split = rays(7, 0.012);
  const splits = split.line.mul(within(far, split.reach, 0.1)).mul(0.55);
  // Light falls in from above: the lower half of the bowl catches it.
  const bowlLight = at.y
    .mul(-0.55)
    .mul(smoothstep(0, 0.35, far))
    .add(0.8);

  // Metal: a hole pushed in, a ring of bare metal, and paint flaked off round it.
  const bare = within(far, ragged(4, 3).mul(0.15).add(0.45), 0.05).toVar();
  const hole = within(far, 0.26, 0.05).toVar();
  const flaked = within(far, ragged(6, 5).mul(0.35).add(0.55), 0.06).toVar();

  // Wood: splinters torn out along the grain.
  const grain = at.mul(vec3(2.6, 1, 1).xy).toVar();
  const torn = within(
    grain.length(),
    at.x.mul(31).add(seed).sin().mul(0.22).add(ragged(5, 2).mul(0.25)).add(0.5),
    0.05,
  ).toVar();
  const woodHole = within(grain.length(), 0.24, 0.1).toVar();

  // Glass: a hole, a frosted ring, and cracks that branch outwards with a web between them.
  const crack = rays(13, 0.011);
  const more = rays(29, 0.007);
  const web = far
    .mul(5.5)
    .add(ragged(3, 4).mul(0.7))
    .fract()
    .sub(0.5)
    .abs()
    .sub(0.455)
    .mul(30)
    .clamp(0, 1)
    .mul(within(far, 0.55, 0.2));
  const cracks = crack.line
    .mul(within(far, crack.reach, 0.05))
    .max(more.line.mul(within(far, more.reach.mul(0.5), 0.1)))
    .max(web.mul(0.5))
    .max(within(far, 0.13, 0.03).mul(0.8))
    .toVar();
  const through = within(far, 0.05, 0.015).toVar();

  // A blast: soot, thick in the middle, thrown out in tongues.
  const tongue = ragged(7, 6).mul(0.45).add(0.55);
  const soot = smoothstep(tongue, tongue.mul(0.35), far)
    .mul(
      ragged(23, 8)
        .mul(smoothstep(0.1, 0.6, far))
        .mul(0.4)
        .oneMinus(),
    )
    .toVar();

  const light = crater
    .mul(mix(bowlLight, float(0.05), deep))
    .add(metal.mul(mix(mix(float(0.16), float(0.75), bare), float(0.008), hole)))
    .add(wood.mul(mix(at.y.mul(-0.3).add(0.85), float(0.04), woodHole)))
    .add(glass.mul(through.oneMinus()))
    .add(scorch);
  m.colorNode = vec3(light);
  m.opacityNode = crater
    .mul(bowl.max(splits).max(deep))
    .add(metal.mul(flaked))
    .add(wood.mul(torn.max(woodHole)))
    .add(glass.mul(cracks.mul(0.9).max(through)))
    .add(scorch.mul(soot).mul(0.93));
  m.metalnessNode = metal.mul(bare).mul(hole.oneMinus()).mul(0.9);
  m.roughnessNode = mix(float(0.92), float(0.35), metal.mul(bare).max(glass));
  // Soot swallows the light of the sky as well; at a flat angle it would shine like wet stone.
  m.aoNode = scorch.oneMinus();
  m.mrtNode = noMotion();
  return m;
}
