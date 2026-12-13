export type AnimationName = 'idle' | 'walk' | 'jog' | 'sprint' | 'crouch' | 'crouchWalk' | 'air';

export interface MotionState {
  /** Horizontal speed, m/s. */
  readonly speed: number;
  readonly crouching: boolean;
  readonly onGround: boolean;
  /** Direction of travel measured from where the body faces (rad): 0 ahead, ±π/2 sideways, π back. */
  readonly heading?: number;
  /** Roll into a turn (rad, positive leans left). */
  readonly lean?: number;
}

/** Past this angle off straight ahead the legs walk backwards instead of twisting further round. */
const BACKPEDAL_FROM = (100 / 180) * Math.PI;

export interface LegPose {
  /** How far the legs turn from where the chest faces (rad). */
  readonly turn: number;
  /** The walk cycle plays in reverse. */
  readonly backwards: boolean;
}

/**
 * How legs carry a body sideways or backwards while the chest faces elsewhere: they turn toward
 * the way it goes, or walk in reverse when that would twist the waist too far. One forward clip
 * then covers every direction, so no strafing animations are needed.
 */
export function legsFor(heading: number): LegPose {
  if (Math.abs(heading) <= BACKPEDAL_FROM) return { turn: heading, backwards: false };
  return { turn: heading - Math.sign(heading) * Math.PI, backwards: true };
}

/** Speeds (m/s) that separate the animations. Derived from movement settings, not guessed. */
export interface AnimationThresholds {
  /** Below this the character counts as standing still. */
  readonly moving: number;
  /** At or above this the jog cycle plays instead of the slow walk. */
  readonly jogging: number;
  /** At or above this the sprint cycle plays. */
  readonly sprinting: number;
}

export function thresholdsFor(walkSpeed: number, sprintSpeed: number): AnimationThresholds {
  return { moving: 0.4, jogging: 2.6, sprinting: (walkSpeed + sprintSpeed) / 2 };
}

/** Chooses the clip for the current motion. Pure, so it is shared by the local and remote players. */
export function selectAnimation(motion: MotionState, t: AnimationThresholds): AnimationName {
  if (!motion.onGround) return 'air';
  if (motion.crouching) return motion.speed >= t.moving ? 'crouchWalk' : 'crouch';
  if (motion.speed < t.moving) return 'idle';
  if (motion.speed >= t.sprinting) return 'sprint';
  return motion.speed >= t.jogging ? 'jog' : 'walk';
}
