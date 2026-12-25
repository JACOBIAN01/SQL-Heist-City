import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
  OctahedronGeometry,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { noMotion } from '../noMotion';

const GRAVITY = 10;
/** Speed kept at a bounce, up and along. */
const BOUNCE = 0.3;
const SKID = 0.55;
/** Slower than this (m/s) downwards at a bounce it stays down. */
const RESTS = 0.8;
/** How long one takes to vanish at the end (s). */
const FADE = 1.2;

export interface Throw {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Which way they fly, mostly. */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly count: number;
  /** m/s. */
  readonly speed: number;
  /** Their size (m); each is a little smaller or larger. */
  readonly size: number;
  readonly colour: number;
  /** How many times longer than thick. */
  readonly long?: number;
  /** The height they land on. */
  readonly floor: number;
  /** They start anywhere on a sheet this large (m), standing along (ax, az). */
  readonly over?: {
    readonly wide: number;
    readonly tall: number;
    readonly ax: number;
    readonly az: number;
  };
}

interface Bit {
  readonly at: Vector3;
  readonly speed: Vector3;
  readonly turn: Euler;
  readonly spin: Vector3;
  readonly size: Vector3;
  floor: number;
  left: number;
  moves: boolean;
}

export type BitKind = 'chips' | 'glass';

/** A splinter of glass: a flat, uneven triangle, seen from both sides. */
function splinter(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-0.5, 0, -0.35, 0.55, 0, -0.1, -0.15, 0, 0.55]), 3),
  );
  g.setIndex([0, 2, 1]);
  g.computeVertexNormals();
  return g;
}

/** A lump of whatever it was, no two sides alike. */
function lump(): BufferGeometry {
  const g = new OctahedronGeometry(0.5, 0);
  const at = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    // The same corner is there several times: it must move the same way each time.
    at.setXYZ(i, x + z * 0.35, y * 0.62 + x * 0.2, z * (x + y > 0 ? 0.75 : 1.1));
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Small pieces that fly off, bounce, and lie about for a while: chips of stone and wood, or glass.
 * Pattern: Object Pool — Why: a blast breaks a street of windows at once; one draw call, and
 * nothing is worked out for what has come to rest.
 */
export class Bits {
  readonly mesh: InstancedMesh;
  private readonly all: Bit[];
  private next = 0;
  private awake = 0;
  private readonly matrix = new Matrix4();
  private readonly quaternion = new Quaternion();
  private readonly size = new Vector3();
  private readonly colour = new Color();

  constructor(
    scene: Scene,
    private readonly kind: BitKind,
    private readonly capacity: number,
    /** How long a piece lies there (s). */
    private readonly stays: number,
    private readonly rng: () => number = Math.random,
  ) {
    const material = new MeshStandardNodeMaterial(
      kind === 'glass'
        ? {
            name: 'glass-bits',
            roughness: 0.06,
            metalness: 0.15,
            transparent: true,
            opacity: 0.62,
            depthWrite: false,
            side: 2,
          }
        : { name: 'chips', roughness: 0.95, flatShading: true },
    );
    if (kind === 'glass') material.mrtNode = noMotion();
    this.mesh = new InstancedMesh(kind === 'glass' ? splinter() : lump(), material, capacity);
    this.mesh.name = material.name;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.matrix.makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, this.matrix);
      this.mesh.setColorAt(i, this.colour);
    }
    this.all = Array.from({ length: capacity }, () => ({
      at: new Vector3(),
      speed: new Vector3(),
      turn: new Euler(),
      spin: new Vector3(),
      size: new Vector3(),
      floor: 0,
      left: 0,
      moves: false,
    }));
    scene.add(this.mesh);
  }

  private spread(by: number): number {
    return (this.rng() * 2 - 1) * by;
  }

  throw(t: Throw): void {
    const { rng } = this;
    for (let n = 0; n < t.count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % this.capacity;
      const b = this.all[i] as Bit;
      const along = t.over ? this.spread(t.over.wide / 2) : 0;
      const up = t.over ? this.spread(t.over.tall / 2) : 0;
      b.at.set(t.x + (t.over?.ax ?? 0) * along, t.y + up, t.z + (t.over?.az ?? 0) * along);
      const push = t.speed * (0.25 + rng() * 0.75);
      b.speed.set(
        t.nx * push + this.spread(t.speed * 0.4),
        t.ny * push + this.spread(t.speed * 0.4) + t.speed * 0.15,
        t.nz * push + this.spread(t.speed * 0.4),
      );
      b.turn.set(rng() * 6, rng() * 6, rng() * 6);
      b.spin.set(this.spread(14), this.spread(9), this.spread(14));
      const size = t.size * (0.45 + rng() * rng() * 1.2);
      b.size.set(size * (t.long ?? 1), size, size);
      b.floor = t.floor;
      b.left = this.stays * (0.7 + rng() * 0.3);
      b.moves = true;
      this.mesh.setColorAt(i, this.colour.setHex(t.colour).multiplyScalar(0.75 + rng() * 0.4));
    }
    this.awake = Math.max(this.awake, this.stays);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    if (this.awake <= 0) {
      this.mesh.visible = false;
      return;
    }
    this.awake -= dt;
    this.mesh.visible = true;
    let changed = false;
    for (let i = 0; i < this.capacity; i++) {
      const b = this.all[i] as Bit;
      if (b.left <= 0) continue;
      b.left -= dt;
      if (b.moves) this.fly(b, dt);
      else if (b.left > FADE) continue; // lies where it was put
      changed = true;
      this.size.copy(b.size).multiplyScalar(Math.max(0, Math.min(1, b.left / FADE)));
      this.mesh.setMatrixAt(
        i,
        this.matrix.compose(b.at, this.quaternion.setFromEuler(b.turn), this.size),
      );
    }
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }

  private fly(b: Bit, dt: number): void {
    b.speed.y -= GRAVITY * dt;
    b.at.addScaledVector(b.speed, dt);
    b.turn.x += b.spin.x * dt;
    b.turn.y += b.spin.y * dt;
    b.turn.z += b.spin.z * dt;
    const rest = b.floor + (this.kind === 'glass' ? 0.006 : b.size.y * 0.3);
    if (b.at.y > rest || b.speed.y > 0) return;
    b.at.y = rest;
    if (-b.speed.y < RESTS) {
      // Glass lies flat, but never quite: that is what glitters.
      b.turn.x = this.kind === 'glass' ? this.spread(0.13) : b.turn.x;
      b.turn.z = this.kind === 'glass' ? this.spread(0.13) : this.spread(0.3);
      b.moves = false;
      return;
    }
    b.speed.y *= -BOUNCE;
    b.speed.x *= SKID;
    b.speed.z *= SKID;
    b.spin.multiplyScalar(0.6);
  }
}
