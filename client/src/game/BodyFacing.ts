/** Below this speed (m/s) the body keeps the direction it last faced: the camera circles it freely. */
const MOVING = 0.4;
/** How fast the body comes round (1/s): running turns have weight, aiming snaps to the crosshair. */
const RUN_TURN_RATE = 11;
const AIM_TURN_RATE = 22;
/** Sideways lean into a turn: radians per (rad/s of turn × m/s of speed), and the most it leans. */
const LEAN_PER_TURN = 0.012;
const MAX_LEAN = 0.22;
/** How fast the lean comes and goes (1/s). */
const LEAN_RATE = 8;

const TAU = Math.PI * 2;

/** The same angle in (−π, π]. */
export function wrapAngle(a: number): number {
  const r = ((a % TAU) + TAU) % TAU;
  return r > Math.PI ? r - TAU : r;
}

export interface FacingInput {
  /** Horizontal velocity, m/s. */
  readonly vx: number;
  readonly vz: number;
  /** Where the camera looks (yaw 0 faces −z). */
  readonly aimYaw: number;
  /** Gun up: the body squares to the crosshair and steps sideways instead of turning. */
  readonly aiming: boolean;
}

/**
 * Which way a body is drawn. On foot the camera circles the player freely and the body turns to
 * where it is running; with the gun up it faces the crosshair and the legs carry it sideways.
 * Purely how it looks: hit-boxes are upright cylinders, so the drawn direction changes no shot.
 * The same rule draws the local player and everybody else.
 */
export class BodyFacing {
  /** Where the body faces (rad). */
  yaw: number;
  /** Direction of travel measured from `yaw` (rad): 0 ahead, ±π/2 sideways, π backwards. */
  heading = 0;
  /** Roll into a turn (rad, positive leans left). */
  lean = 0;

  constructor(yaw = 0) {
    this.yaw = yaw;
  }

  /** Faces `yaw` at once (a respawn, or getting out of a car). */
  reset(yaw: number): void {
    this.yaw = yaw;
    this.heading = 0;
    this.lean = 0;
  }

  update(input: FacingInput, dtSeconds: number): void {
    const speed = Math.hypot(input.vx, input.vz);
    const moving = speed >= MOVING;
    const travel = moving ? Math.atan2(-input.vx, -input.vz) : this.yaw;
    const target = input.aiming ? input.aimYaw : travel;
    const rate = input.aiming ? AIM_TURN_RATE : RUN_TURN_RATE;

    const turn = wrapAngle(target - this.yaw) * (1 - Math.exp(-rate * dtSeconds));
    this.yaw = wrapAngle(this.yaw + turn);
    // Running, the legs always go the way the body faces; only a raised gun splits the two.
    this.heading = input.aiming && moving ? wrapAngle(travel - this.yaw) : 0;

    const turnRate = dtSeconds > 0 ? turn / dtSeconds : 0;
    const wanted =
      input.aiming || !moving
        ? 0
        : Math.max(-MAX_LEAN, Math.min(MAX_LEAN, turnRate * speed * LEAN_PER_TURN));
    this.lean += (wanted - this.lean) * (1 - Math.exp(-LEAN_RATE * dtSeconds));
  }
}
