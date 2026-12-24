import {
  CylinderGeometry,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';

const GRAVITY = 14;
const LIFE = 6;
const RADIUS = 0.012;
/** Speed kept (up, and along the ground) at a bounce. */
const BOUNCE = 0.35;

interface Casing {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  floor: number;
  turn: number;
  spin: number;
  left: number;
}

/**
 * Brass thrown out of a gun: it spins, bounces once or twice and lies there a while.
 * Pattern: Object Pool — Why: a machine gun throws a dozen a second; one draw call, nothing allocated.
 */
export class Casings {
  readonly mesh: InstancedMesh;
  private readonly all: Casing[];
  private next = 0;
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly euler = new Euler();
  private readonly size = new Vector3();
  private readonly matrix = new Matrix4();

  constructor(
    scene: Scene,
    capacity = 48,
    private readonly rng: () => number = Math.random,
  ) {
    this.all = Array.from({ length: capacity }, () => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      floor: 0,
      turn: 0,
      spin: 0,
      left: 0,
    }));
    this.mesh = new InstancedMesh(
      new CylinderGeometry(RADIUS, RADIUS, 0.055, 6),
      new MeshStandardMaterial({ color: 0xd9a441, roughness: 0.3, metalness: 0.9 }),
      capacity,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Throws one out to the right of where `yaw` looks; `floor` is the height it lands on. */
  eject(x: number, y: number, z: number, yaw: number, floor: number): void {
    const c = this.all[this.next] as Casing;
    this.next = (this.next + 1) % this.all.length;
    const out = 1.4 + this.rng() * 0.8;
    const back = this.rng() * 0.6;
    c.x = x;
    c.y = y;
    c.z = z;
    c.vx = Math.cos(yaw) * out + Math.sin(yaw) * back;
    c.vz = -Math.sin(yaw) * out + Math.cos(yaw) * back;
    c.vy = 1.6 + this.rng();
    c.floor = floor;
    c.turn = this.rng() * 6;
    c.spin = 14 + this.rng() * 14;
    c.left = LIFE;
  }

  update(dtSeconds: number): void {
    let any = false;
    this.all.forEach((c, i) => {
      if (c.left > 0) {
        any = true;
        c.left -= dtSeconds;
        c.vy -= GRAVITY * dtSeconds;
        c.x += c.vx * dtSeconds;
        c.y += c.vy * dtSeconds;
        c.z += c.vz * dtSeconds;
        c.turn += c.spin * dtSeconds;
        if (c.y < c.floor + RADIUS) {
          c.y = c.floor + RADIUS;
          c.vy = Math.abs(c.vy) < 0.6 ? 0 : -c.vy * BOUNCE;
          c.vx *= BOUNCE;
          c.vz *= BOUNCE;
          c.spin *= BOUNCE;
        }
      }
      this.at.set(c.x, c.y, c.z);
      this.turn.setFromEuler(this.euler.set(Math.PI / 2, c.turn, c.turn * 0.4));
      this.mesh.setMatrixAt(
        i,
        this.matrix.compose(this.at, this.turn, this.size.setScalar(c.left > 0 ? 1 : 0)),
      );
    });
    this.mesh.visible = any;
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
