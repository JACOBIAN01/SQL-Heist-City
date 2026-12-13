import type { HeistSettings } from '@heist/shared';
import type { Player } from '../../game/Player';

type Settings = HeistSettings['police'];

/** Slower than this (m/s) counts as giving up. */
const STANDING = 0.7;

/**
 * One player being arrested (44.4): an officer close by, and the player not going anywhere. Being
 * knocked down next to an officer counts too. Moving off, or losing the officer, breaks it.
 */
export class Arrest {
  private held = 0;

  /** Whether somebody could be arrested as they are now. */
  static givesUp(player: Player): boolean {
    const { vx, vz, down } = player.body;
    return player.alive && player.vehicleId === 0 && (down > 0 || Math.hypot(vx, vz) < STANDING);
  }

  /** `officerNear`: one stands within reach and sees them. Says what just changed, if anything. */
  step(
    player: Player,
    officerNear: boolean,
    dt: number,
    s: Settings,
  ): 'holding' | 'broken' | 'arrested' | undefined {
    if (!officerNear || !Arrest.givesUp(player)) {
      const was = this.held > 0;
      this.held = 0;
      return was ? 'broken' : undefined;
    }
    const first = this.held === 0;
    this.held += dt;
    if (this.held >= s.arrestSeconds) {
      this.held = 0;
      return 'arrested';
    }
    return first ? 'holding' : undefined;
  }
}
