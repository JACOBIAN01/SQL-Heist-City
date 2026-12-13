import { z } from 'zod';

/**
 * Movement tuning. Defaults only: the admin settings table can override any
 * value (docs/gameplay.md), and server and client must read the same numbers
 * or prediction drifts.
 */
export const movementSettingsSchema = z.object({
  /** m/s */
  walkSpeed: z.number().positive().default(4.2),
  sprintSpeed: z.number().positive().default(6.8),
  crouchSpeed: z.number().positive().default(2.0),
  /** Sliding along a wall in cover (42.2). */
  coverSpeed: z.number().positive().default(2.6),
  /** m/s² toward the wanted velocity on the ground / in the air. */
  groundAccel: z.number().positive().default(60),
  airAccel: z.number().positive().default(14),
  /** Initial upward speed of a jump (m/s). With gravity 20 → ~1.1 m high. */
  jumpSpeed: z.number().positive().default(6.7),
  gravity: z.number().positive().default(20),
  /** Fastest fall speed (m/s); keeps fast falls from skipping thin boxes. */
  terminalSpeed: z.number().positive().default(25),
  /** Body size (m). The body is an upright box of this footprint. */
  radius: z.number().positive().default(0.35),
  standHeight: z.number().positive().default(1.8),
  crouchHeight: z.number().positive().default(1.1),
  /**
   * Where the camera pivots / bullets leave, measured from the feet (m), and the
   * sideways shoulder offset. Shared so the crosshair and the server's shot
   * start from the exact same line.
   */
  eyeHeight: z.number().positive().default(1.55),
  crouchEyeHeight: z.number().positive().default(1.0),
  shoulder: z.number().min(0).default(0.55),
  /** Highest ledge walked up without jumping (stairs, kerbs). */
  stepHeight: z.number().min(0).default(0.35),
  /** Highest ledge a jump toward it carries you onto (low walls, crates, car roofs are not boxes). */
  vaultHeight: z.number().min(0).default(1.6),
  /** Landing faster than this (m/s) leaves you on the ground: 13 is a fall of about 4 m. */
  hardLanding: z.number().positive().default(13),
  /** How long (s) you lie after being knocked down, getting up included. */
  downSeconds: z.number().min(0).max(4).default(1.6),
  /** How fast somebody sliding along the ground slows down (m/s²). */
  downFriction: z.number().positive().default(9),
});

export type MovementSettings = z.infer<typeof movementSettingsSchema>;
export const DEFAULT_MOVEMENT_SETTINGS: MovementSettings = movementSettingsSchema.parse({});
