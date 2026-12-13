import type { PadTarget } from './GamepadAdapter';
import type { Action } from '@heist/shared';

export interface AimTarget {
  readonly x: number;
  /** Middle of the body. */
  readonly y: number;
  readonly z: number;
}

/** Where the player looks from, and the people worth helping to aim at (visible, not squad-mates). */
export interface AimScene {
  readonly eye: AimTarget;
  readonly yaw: number;
  readonly pitch: number;
  /** A gun is up and can be aimed. */
  readonly aiming: boolean;
  targets(): Iterable<AimTarget>;
}

/** Within this angle (rad) of somebody the view turns slower; narrower far away. */
const STICKY = 0.12;
const STICKY_SPEED = 0.5;
/** Within this angle, aiming, the view drifts toward them this fast (rad/s). */
const PULL = 0.09;
const PULL_RATE = 0.35;
const RANGE = 60;
/** Seconds after the last stick or thumb movement during which the view may drift. */
const ACTIVE = 0.6;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Help for thumbs (42.4): over somebody the view turns slower, and with the gun up it leans toward
 * them a little. A mouse needs none of it and never passes through here.
 * Pattern: Decorator — Why: the gamepad and touch adapters keep calling the same `look`; the help
 * is wrapped round it, and taking it away (the setting) changes nothing else.
 */
export class AimAssist implements PadTarget {
  private near: { yaw: number; pitch: number; off: number } | undefined;
  private active = 0;

  constructor(
    private readonly inner: PadTarget,
    private readonly scene: () => AimScene,
    private readonly enabled: () => boolean,
  ) {}

  setStick(x: number, y: number): void {
    this.inner.setStick(x, y);
  }

  setActionHeld(action: Action, held: boolean): void {
    this.inner.setActionHeld(action, held);
  }

  look(dYaw: number, dPitch: number): void {
    if (dYaw === 0 && dPitch === 0) return;
    this.active = ACTIVE;
    const slow = this.near && this.near.off < STICKY ? STICKY_SPEED : 1;
    this.inner.look(dYaw * slow, dPitch * slow);
  }

  /** Once a frame, before the sticks are read. */
  update(dtSeconds: number): void {
    this.active = Math.max(0, this.active - dtSeconds);
    this.near = undefined;
    if (!this.enabled() || this.active === 0) return;
    const scene = this.scene();
    for (const t of scene.targets()) {
      const dx = t.x - scene.eye.x;
      const dy = t.y - scene.eye.y;
      const dz = t.z - scene.eye.z;
      const flat = Math.hypot(dx, dz);
      if (flat > RANGE || flat < 1) continue;
      const yaw = wrap(Math.atan2(-dx, -dz) - scene.yaw);
      const pitch = Math.atan2(dy, flat) - scene.pitch;
      const off = Math.hypot(yaw, pitch);
      if (off < (this.near?.off ?? STICKY)) this.near = { yaw, pitch, off };
    }
    if (!this.near || !scene.aiming || this.near.off > PULL || this.near.off < 0.004) return;
    const step = Math.min(this.near.off, PULL_RATE * dtSeconds) / this.near.off;
    // `look` takes turns the way a stick gives them: right and down are positive.
    this.inner.look(-this.near.yaw * step, -this.near.pitch * step);
  }
}
