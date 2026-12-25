import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  Vector3,
  type Scene,
} from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, float, mix, smoothstep, uv, varying, vec3 } from 'three/tsl';
import { noMotion } from '../noMotion';
import type { Bits } from './Bits';
import type { Marks } from './Marks';
import type { Pane } from './targets';

/** What stays in the frame of a broken window. In front of the opening by this much (m). */
const LIFT = 0.012;
/** Pieces per square metre of glass, and at least and at most. */
const PIECES = { each: 26, least: 16, most: 80 } as const;
const UP = new Vector3(0, 1, 0);

/**
 * Counts the bullets a pane has taken, and lets it fall out of its frame when it has had enough
 * (62.4). What is left in the frame is drawn here; the opening itself by whoever owns the pane.
 * Pattern: Object Pool — Why: windows are broken until this many more have been; then the first is
 * whole again, so a long match does not pile them up.
 */
export class BrokenGlass {
  readonly mesh: InstancedMesh;
  private readonly look: InstancedBufferAttribute;
  private readonly shots = new Map<string, number>();
  private readonly gone: (Pane | undefined)[];
  private next = 0;
  private readonly right = new Vector3();
  private readonly out = new Vector3();
  private readonly matrix = new Matrix4();
  private readonly colour = new Color();

  constructor(
    scene: Scene,
    private readonly pieces: Pick<Bits, 'throw'>,
    private readonly marks: Pick<Marks, 'forget'>,
    private readonly floor: (x: number, y: number, z: number) => number,
    private readonly capacity = 160,
    private readonly rng: () => number = Math.random,
  ) {
    this.gone = Array.from({ length: capacity }, () => undefined);
    const geometry = new PlaneGeometry(1, 1);
    this.look = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    geometry.setAttribute('aPane', this.look);
    this.mesh = new InstancedMesh(geometry, splintersMaterial(), capacity);
    this.mesh.name = 'broken-glass';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
    for (let i = 0; i < capacity; i++) this.mesh.setColorAt(i, this.colour);
    scene.add(this.mesh);
  }

  /** A bullet with this much behind it (1 a pistol's) went into the pane. True when it fell out. */
  hit(pane: Pane, force = 1): boolean {
    if (pane.broken) return false;
    const taken = (this.shots.get(pane.key) ?? 0) + force;
    if (taken >= pane.holds) {
      this.shatter(pane, 1.6);
      return true;
    }
    if (!this.shots.has(pane.key)) pane.crack?.();
    this.shots.set(pane.key, taken);
    return false;
  }

  /** Out it goes, its pieces flying at `speed` (m/s): outwards, or in where that is below zero. */
  shatter(pane: Pane, speed: number): void {
    if (pane.broken) return;
    pane.setBroken(true);
    this.shots.delete(pane.key);
    this.marks.forget(pane.key);
    const out = Math.sign(speed);
    const [x, z] = [pane.x + pane.nx * 0.1 * out, pane.z + pane.nz * 0.1 * out];
    this.pieces.throw({
      x,
      y: pane.y,
      z,
      nx: pane.nx * out,
      ny: 0,
      nz: pane.nz * out,
      count: Math.round(
        Math.min(PIECES.most, Math.max(PIECES.least, pane.wide * pane.tall * PIECES.each)),
      ),
      speed: Math.abs(speed),
      size: 0.1,
      colour: pane.colour,
      floor: this.floor(pane.x + pane.nx * 0.6, pane.y, pane.z + pane.nz * 0.6),
      over: pane,
    });
    if (pane.flat) this.leave(pane);
  }

  private leave(pane: Pane): void {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    this.gone[i]?.setBroken(false);
    this.gone[i] = pane;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    this.right.set(pane.ax, 0, pane.az);
    this.out.set(pane.nx, 0, pane.nz);
    this.matrix
      .makeBasis(this.right.multiplyScalar(pane.wide), UP, this.out)
      .scale(new Vector3(1, pane.tall, 1))
      .setPosition(pane.x + pane.nx * LIFT, pane.y, pane.z + pane.nz * LIFT);
    this.mesh.setMatrixAt(i, this.matrix);
    this.mesh.setColorAt(i, this.colour.setHex(pane.colour));
    this.look.setXYZ(i, pane.wide, pane.tall, this.rng());
    this.look.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** Splinters that stand in the frame all round, longest at the foot; nothing between them. */
function splintersMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({
    name: 'broken-glass',
    transparent: true,
    depthWrite: false,
    side: 2,
    metalness: 0,
  });
  const pane = varying(attribute<'vec3'>('aPane', 'vec3'));
  const at = uv().mul(pane.xy).toVar();
  const hash = (n: Node<'float'>, s: number) =>
    n
      .mul(12.9898)
      .add(pane.z.mul(78.2))
      .add(s * 3.7)
      .sin()
      .mul(43758.5453)
      .fract();
  /** How far splinters reach in from one edge, at `along` it (m). */
  const teeth = (along: Node<'float'>, longest: number, s: number) => {
    const lane = along
      .div(0.19)
      .add(hash(float(s), s))
      .toVar();
    const which = lane.floor().toVar();
    const tip = hash(which, s).mul(0.8).add(0.1).toVar();
    const f = lane.fract().toVar();
    const slope = f.lessThan(tip).select(f.div(tip), f.oneMinus().div(tip.oneMinus()));
    const tall = hash(which, s + 1).toVar();
    return slope
      .mul(tall.mul(tall).mul(longest))
      .add(hash(which, s + 2).mul(0.025))
      .min(pane.xy.x.min(pane.y).mul(0.45));
  };
  const deep = teeth(at.x, 0.5, 1)
    .sub(at.y)
    .max(teeth(at.x, 0.26, 4).sub(pane.y.sub(at.y)))
    .max(teeth(at.y, 0.3, 7).sub(at.x))
    .max(teeth(at.y, 0.3, 10).sub(pane.x.sub(at.x)))
    .toVar();
  const kept = smoothstep(0, 0.004, deep).toVar();
  const cut = kept.mul(smoothstep(0.014, 0.004, deep)).toVar();
  m.colorNode = mix(vec3(0.35), vec3(1.4), cut);
  m.opacityNode = kept.mul(mix(float(0.46), float(0.92), cut));
  m.roughnessNode = float(0.05);
  m.mrtNode = noMotion();
  return m;
}
