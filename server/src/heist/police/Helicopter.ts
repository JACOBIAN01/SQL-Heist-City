import { raycastMap, type HeistSettings } from '@heist/shared';
import type { Player } from '../../game/Player';
import type { MatchApi } from '../MatchApi';
import { CHEST } from '../NpcDriver';

type Settings = HeistSettings['police'];

/** It comes from this far off (m), and leaves the same way. */
const COMES_FROM = 150;
/** Searching, its light sweeps this wide (m) round the middle of the area, one turn in so long (s). */
const SWEEP = 0.6;
const SWEEP_SECONDS = 11;

/**
 * A police helicopter (44.5): it flies to where the player was last seen and looks down. A roof
 * hides them from it, and it is slower than a fast car.
 */
export class Helicopter {
  x: number;
  z: number;
  readonly y: number;
  lookX: number;
  lookZ: number;
  private time = 0;

  constructor(
    readonly id: number,
    target: { readonly x: number; readonly z: number },
    angle: number,
    height: number,
  ) {
    this.x = target.x + Math.sin(angle) * COMES_FROM;
    this.z = target.z + Math.cos(angle) * COMES_FROM;
    this.y = height;
    this.lookX = target.x;
    this.lookZ = target.z;
  }

  /** Flies on toward the middle of a search area `radius` wide, its light going round in it. */
  fly(
    area: { readonly x: number; readonly z: number; readonly seen: boolean },
    radius: number,
    dt: number,
    s: Settings,
  ): void {
    this.time += dt;
    const turn = (this.time / SWEEP_SECONDS) * Math.PI * 2;
    const wide = area.seen ? 0 : radius * SWEEP;
    this.lookX = area.x + Math.sin(turn) * wide;
    this.lookZ = area.z + Math.cos(turn) * wide;
    const dx = this.lookX - this.x;
    const dz = this.lookZ - this.z;
    const d = Math.hypot(dx, dz);
    // It hangs back a little: straight overhead it would be out of everybody's view.
    const step = Math.min(Math.max(0, d - 12), s.helicopterSpeed * dt);
    if (step <= 0) return;
    this.x += (dx / d) * step;
    this.z += (dz / d) * step;
  }

  sees(match: MatchApi, player: Player, s: Settings): boolean {
    const dx = player.body.x - this.x;
    const dy = player.body.y + CHEST - this.y;
    const dz = player.body.z - this.z;
    if (Math.hypot(dx, dz) > s.helicopterSight) return false;
    const d = Math.hypot(dx, dy, dz);
    const hit = raycastMap(match.map, this.x, this.y, this.z, dx / d, dy / d, dz / d, d);
    return hit === undefined || hit > d - 0.5;
  }
}
