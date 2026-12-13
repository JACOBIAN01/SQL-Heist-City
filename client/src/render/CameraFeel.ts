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
/** With "less motion" on, only this share of all of it is left. */
const CALM = 0.15;

interface Placed {
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
}

/**
 * What the body feels, shown by the camera: a jolt when hit or near an explosion, a push back from
 * each shot, a wider view at a run. Purely how it looks: nothing here moves where you aim.
 * Shake follows "trauma" that fades evenly and is squared, so small knocks stay small.
 */
export class CameraFeel {
  private trauma = 0;
  private punch = 0;
  private widen = 0;
  private time = 0;

  constructor(private readonly calm: () => boolean = () => false) {}

  /** Something hit you: 0 (nothing) to 1 (an explosion beside you). */
  jolt(amount: number): void {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  /** A shot of your own, by the gun's recoil (rad). */
  recoil(kick: number): void {
    this.punch = Math.min(PUNCH_MAX, this.punch + kick * PUNCH_PER_KICK);
  }

  /** `pace` is 0 at a jog or slower, 1 at a full sprint. */
  update(pace: number, dtSeconds: number): void {
    this.time += dtSeconds;
    this.trauma = Math.max(0, this.trauma - dtSeconds / SHAKE_SECONDS);
    this.punch *= Math.exp(-PUNCH_RETURN * dtSeconds);
    const want = Math.max(0, Math.min(1, pace));
    this.widen += (want - this.widen) * (1 - Math.exp(-SPRINT_EASE * dtSeconds));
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
    const s = this.trauma * this.trauma * this.share;
    const back = this.punch * this.share;
    const t = this.time;
    if (back > 1e-4) {
      const flat = Math.cos(pitch) * back;
      camera.position.x += Math.sin(yaw) * flat;
      camera.position.y -= Math.sin(pitch) * back;
      camera.position.z += Math.cos(yaw) * flat;
    }
    if (s <= 1e-4) return;
    // Sines with unrelated periods: smooth, never the same twice, and no noise tables.
    camera.position.x += SHAKE_MOVE * s * Math.sin(t * 47);
    camera.position.y += SHAKE_MOVE * s * Math.sin(t * 59 + 1);
    camera.rotation.x += SHAKE_TURN * s * Math.sin(t * 53 + 2);
    camera.rotation.y += SHAKE_TURN * s * Math.sin(t * 41 + 4);
    camera.rotation.z += SHAKE_TURN * s * Math.sin(t * 37 + 5);
  }
}
