import type { HeistSettings } from '@heist/shared';

type Settings = HeistSettings['police'];

/**
 * What the police know of one wanted player (44.2): where they were last seen, and how long it has
 * been since. Everything the police do aims at this, never at where the player really is, so
 * breaking the line of sight and slipping away works.
 */
export class SearchArea {
  seen = true;
  /** Where they were last seen: the middle of the area. */
  x: number;
  z: number;
  /** Seconds toward losing a star. */
  private away = 0;

  constructor(at: { readonly x: number; readonly z: number }) {
    this.x = at.x;
    this.z = at.z;
  }

  /** Somebody has them in sight, or they did something that gave them away. */
  spot(at: { readonly x: number; readonly z: number }): void {
    this.seen = true;
    this.x = at.x;
    this.z = at.z;
    this.away = 0;
  }

  static radius(stars: number, s: Settings): number {
    return s.searchRadius + s.searchRadiusPerStar * stars;
  }

  /** Nobody sees them for `dt` seconds; true when that has earned them a star less. */
  unseen(
    at: { readonly x: number; readonly z: number },
    stars: number,
    dt: number,
    s: Settings,
  ): boolean {
    this.seen = false;
    const outside = Math.hypot(at.x - this.x, at.z - this.z) > SearchArea.radius(stars, s);
    this.away += outside ? dt : dt * s.hidingShare;
    if (this.away < s.escapeSeconds) return false;
    this.away = 0;
    return true;
  }
}
