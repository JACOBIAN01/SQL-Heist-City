/** How far (rad) the view turns and (m) moves at full shake. */
const SHAKE_TURN = 0.035;
const SHAKE_MOVE = 0.09;
/** Full shake dies away in about this long (s). */
const SHAKE_SECONDS = 0.7;
/** Recoil: how far back the camera jumps per radian of the gun's kick (m), and how fast it returns (1/s). */
const PUNCH_PER_KICK = 3.2;
const PUNCH_MAX = 0.22;
const PUNCH_RETURN = 11;
/** At a full sprint the view is this much wider, eased in at this rate (1/s). */
const SPRINT_WIDEN = 0.1;
const SPRINT_EASE = 4;
/** Leaning into a turn or a sidestep: the most the view tilts (rad), and how fast it gets there (1/s). */
const LEAN = 0.045;
const LEAN_EASE = 5;
/** A step sways the view this far (m), up and down and side to side, and this many of them make a metre. */
const SWAY_UP = 0.014;
const SWAY_SIDE = 0.011;
const STEPS_PER_METRE = 0.72;
const FULL_SWAY_SPEED = 6;
/** Standing still you breathe: how far (m), and how often (rad/s). */
const BREATH = 0.005;
const BREATH_RATE = 1.5;
/** Landing pushes the view down on a spring: its strength, its damping, and speed per m/s of the fall. */
const SPRING = 170;
const DAMPING = 17;
const DIP_PER_SPEED = 0.36;
const DIP_FROM = 2;
const DIP_FASTEST = 12;
/** Aiming, hands are held still: this share of sway and breath is left. */
const STEADY = 0.15;
/** Near top speed a car trembles, from this pace on, this hard (as trauma squared). */
const TREMBLE_FROM = 0.7;
const TREMBLE = 0.05;
/** The spring is stepped no coarser than this (s). */
const FINEST = 1 / 60;
/** With "less motion" on, only this share of all of it is left. */
const CALM = 0.15;

interface Placed {
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
}

/** What the body does this frame, as far as the camera feels it. */
export interface Motion {
  /** 0 at a jog or slower, or in a slow car; 1 at a full sprint or at top speed. */
  readonly pace: number;
  /** On foot: how fast over the ground (m/s). Not given in a car. */
  readonly walk?: number | undefined;
  readonly onGround?: boolean | undefined;
  /** Up and down (m/s), up positive. */
  readonly rise?: number | undefined;
  /** Pulled to a side, by a turn or a sidestep: −1 (left) to 1 (right). */
  readonly side?: number | undefined;
  readonly aiming?: boolean | undefined;
}

/**
 * What the body feels, shown by the camera: a jolt when hit or near an explosion, a push back from
 * each shot, a wider view at a run, a lean into a turn, the sway of steps, a dip on landing. Purely how it looks: nothing here moves where you aim.
 * Shake follows "trauma" that fades evenly and is squared, so small knocks stay small.
 */
export class CameraFeel {
  private trauma = 0;
  private punch = 0;
  private widen = 0;
  private time = 0;
  private lean = 0;
  private stride = 0;
  private sway = 0;
  private breath = 0;
  private tremble = 0;
  private fall = 0;
  private dip = 0;
  private dipSpeed = 0;

  constructor(private readonly calm: () => boolean = () => false) {}

  /** Something hit you: 0 (nothing) to 1 (an explosion beside you). */
  jolt(amount: number): void {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  /** A shot of your own, by the gun's recoil (rad). */
  recoil(kick: number): void {
    this.punch = Math.min(PUNCH_MAX, this.punch + kick * PUNCH_PER_KICK);
  }

  update(motion: Motion, dtSeconds: number): void {
    const { pace, walk } = motion;
    this.time += dtSeconds;
    this.trauma = Math.max(0, this.trauma - dtSeconds / SHAKE_SECONDS);
    this.punch *= Math.exp(-PUNCH_RETURN * dtSeconds);
    const want = Math.max(0, Math.min(1, pace));
    this.widen += (want - this.widen) * (1 - Math.exp(-SPRINT_EASE * dtSeconds));
    const side = Math.max(-1, Math.min(1, motion.side ?? 0));
    this.lean += (side - this.lean) * (1 - Math.exp(-LEAN_EASE * dtSeconds));

    const steady = motion.aiming ? STEADY : 1;
    const walking = motion.onGround ? Math.min(1, (walk ?? 0) / FULL_SWAY_SPEED) : 0;
    const ease = 1 - Math.exp(-LEAN_EASE * dtSeconds);
    this.stride += (walk ?? 0) * STEPS_PER_METRE * Math.PI * dtSeconds;
    this.sway += (walking * steady - this.sway) * ease;
    this.breath += ((walk === undefined ? 0 : (1 - walking) * steady) - this.breath) * ease;
    const near = walk === undefined ? Math.max(0, want - TREMBLE_FROM) / (1 - TREMBLE_FROM) : 0;
    this.tremble = near * near * TREMBLE;
    this.land(motion, dtSeconds);
  }

  /** A fall ends: down goes the view, and up again. */
  private land(motion: Motion, dtSeconds: number): void {
    if (motion.onGround === false) this.fall = Math.max(0, -(motion.rise ?? 0));
    else if (this.fall > 0) {
      if (this.fall > DIP_FROM) this.dipSpeed -= Math.min(this.fall, DIP_FASTEST) * DIP_PER_SPEED;
      this.fall = 0;
    }
    for (let left = Math.min(dtSeconds, 0.25); left > 0; left -= FINEST) {
      const dt = Math.min(left, FINEST);
      this.dipSpeed -= (this.dip * SPRING + this.dipSpeed * DAMPING) * dt;
      this.dip += this.dipSpeed * dt;
    }
  }

  private get share(): number {
    return this.calm() ? CALM : 1;
  }

  /** Multiplier for the field of view. */
  get fovScale(): number {
    return 1 + SPRINT_WIDEN * this.widen * this.share;
  }

  /** Moves an already placed camera (looking along yaw, pitch). Call last. */
  apply(camera: Placed, yaw: number, pitch: number): void {
    const s = (this.trauma * this.trauma + this.tremble) * this.share;
    const back = this.punch * this.share;
    const t = this.time;
    if (back > 1e-4) {
      const flat = Math.cos(pitch) * back;
      camera.position.x += Math.sin(yaw) * flat;
      camera.position.y -= Math.sin(pitch) * back;
      camera.position.z += Math.cos(yaw) * flat;
    }
    const sideways = SWAY_SIDE * this.sway * Math.sin(this.stride) * this.share;
    camera.position.x += Math.cos(yaw) * sideways;
    camera.position.z -= Math.sin(yaw) * sideways;
    camera.position.y +=
      (this.dip +
        SWAY_UP * this.sway * Math.cos(this.stride * 2) +
        BREATH * this.breath * Math.sin(t * BREATH_RATE)) *
      this.share;
    camera.rotation.z -= LEAN * this.lean * this.share;
    if (s <= 1e-4) return;
    // Sines with unrelated periods: smooth, never the same twice, and no noise tables.
    camera.position.x += SHAKE_MOVE * s * Math.sin(t * 47);
    camera.position.y += SHAKE_MOVE * s * Math.sin(t * 59 + 1);
    camera.rotation.x += SHAKE_TURN * s * Math.sin(t * 53 + 2);
    camera.rotation.y += SHAKE_TURN * s * Math.sin(t * 41 + 4);
    camera.rotation.z += SHAKE_TURN * s * Math.sin(t * 37 + 5);
  }
}
