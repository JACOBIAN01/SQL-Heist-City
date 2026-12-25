import {
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector2,
  Vector3,
  type Scene,
} from 'three';

const GRAVITY = 11;
/** How long one lies there (s), and how long it takes to vanish. */
const LIFE = 24;
const FADE = 0.4;
/** Speed kept (up, and along the ground) at a bounce. */
const BOUNCE = 0.38;
/** Slower than this (m/s) downwards it no longer bounces, and rolls to a stop by this much a second. */
const RESTS = 0.55;
const ROLLS = 2.2;

/** A rifle case (m), half as large again as a real one, to be seen: each gun's is this, larger or smaller. */
const RADIUS = 0.0092;
const LENGTH = 0.066;

interface Casing {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  floor: number;
  /** Where its long side points, how it tumbles over it, and how it rolls round it (rad). */
  heading: number;
  tumble: number;
  roll: number;
  spin: number;
  thick: number;
  long: number;
  left: number;
  moves: boolean;
}

/** A case with its rim, groove, shoulder and open mouth, lying along x. */
function brass(): LatheGeometry {
  const [r, l] = [RADIUS, LENGTH];
  const outline = [
    [0, 0],
    [r * 1.08, 0],
    [r * 1.08, l * 0.04],
    [r * 0.88, l * 0.06],
    [r * 0.88, l * 0.09],
    [r, l * 0.12],
    [r * 0.97, l * 0.72],
    [r * 0.72, l * 0.8],
    [r * 0.72, l],
    [r * 0.6, l],
    [r * 0.6, l * 0.6],
    [0, l * 0.6],
  ].map(([x, y]) => new Vector2(x, y));
  const g = new LatheGeometry(outline, 10);
  g.translate(0, -l / 2, 0).rotateZ(-Math.PI / 2);
  return g;
}

/**
 * Brass thrown out of a gun: it tumbles, bounces, rolls to a stop and lies there a while.
 * Pattern: Object Pool — Why: a machine gun throws a dozen a second; one draw call, nothing allocated.
 */
export class Casings {
  readonly mesh: InstancedMesh;
  private readonly all: Casing[];
  private next = 0;
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly euler = new Euler(0, 0, 0, 'YZX');
  private readonly size = new Vector3();
  private readonly matrix = new Matrix4();

  constructor(
    scene: Scene,
    capacity = 160,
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
      heading: 0,
      tumble: 0,
      roll: 0,
      spin: 0,
      thick: 1,
      long: 1,
      left: 0,
      moves: false,
    }));
    this.mesh = new InstancedMesh(
      brass(),
      new MeshStandardMaterial({ color: 0xd9a441, roughness: 0.28, metalness: 1, side: 2 }),
      capacity,
    );
    this.mesh.name = 'casings';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.visible = false;
    this.matrix.makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i++) this.mesh.setMatrixAt(i, this.matrix);
    scene.add(this.mesh);
  }

  /** Throws one out to the right of where `yaw` looks; `floor` is the height it lands on. */
  eject(
    x: number,
    y: number,
    z: number,
    yaw: number,
    floor: number,
    size: { readonly thick: number; readonly long: number } = { thick: 1, long: 1 },
  ): void {
    const c = this.all[this.next] as Casing;
    this.next = (this.next + 1) % this.all.length;
    const out = 1.5 + this.rng() * 1.1;
    const back = this.rng() * 0.8 - 0.1;
    c.x = x;
    c.y = y;
    c.z = z;
    c.vx = Math.cos(yaw) * out + Math.sin(yaw) * back;
    c.vz = -Math.sin(yaw) * out + Math.cos(yaw) * back;
    c.vy = 1.5 + this.rng() * 1.1;
    c.floor = floor;
    c.heading = this.rng() * Math.PI * 2;
    c.tumble = this.rng() * 6;
    c.roll = 0;
    c.spin = 18 + this.rng() * 22;
    c.thick = size.thick;
    c.long = size.long;
    c.left = LIFE;
    c.moves = true;
  }

  update(dtSeconds: number): void {
    let any = false;
    let changed = false;
    this.all.forEach((c, i) => {
      if (c.left <= 0) return;
      any = true;
      c.left -= dtSeconds;
      if (c.moves) this.fly(c, dtSeconds);
      else if (c.left > FADE) return; // lies where it was put
      changed = true;
      const shown = Math.max(0, Math.min(1, c.left / FADE));
      this.at.set(c.x, c.y, c.z);
      this.turn.setFromEuler(this.euler.set(c.roll, c.heading, c.tumble));
      this.size.set(c.long * shown, c.thick * shown, c.thick * shown);
      this.mesh.setMatrixAt(i, this.matrix.compose(this.at, this.turn, this.size));
    });
    this.mesh.visible = any;
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }

  private fly(c: Casing, dt: number): void {
    const rest = c.floor + RADIUS * c.thick;
    const grounded = c.y <= rest && c.vy === 0;
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    if (!grounded) {
      c.vy -= GRAVITY * dt;
      c.y += c.vy * dt;
      c.tumble += c.spin * dt;
      if (c.y >= rest) return;
      c.y = rest;
      c.vy = Math.abs(c.vy) < RESTS ? 0 : -c.vy * BOUNCE;
      c.vx *= 0.6;
      c.vz *= 0.6;
      c.spin *= 0.5 + this.rng() * 0.3;
      // It leaves the ground turned another way.
      c.heading += (this.rng() - 0.5) * 1.6;
      return;
    }
    // On its side now: it lies down flat and rolls across the way it points.
    const flat = Math.round(c.tumble / Math.PI) * Math.PI;
    c.tumble += (flat - c.tumble) * Math.min(1, dt * 18);
    const across = -c.vx * Math.sin(c.heading) - c.vz * Math.cos(c.heading);
    c.roll += (across / (RADIUS * c.thick)) * dt;
    const speed = Math.hypot(c.vx, c.vz);
    const slower = Math.max(0, speed - ROLLS * dt) / (speed || 1);
    c.vx *= slower;
    c.vz *= slower;
    if (speed < 0.02 && Math.abs(flat - c.tumble) < 0.02) {
      c.tumble = flat;
      c.moves = false;
    }
  }
}
