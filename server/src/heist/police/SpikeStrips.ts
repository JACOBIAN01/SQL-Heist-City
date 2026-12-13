import type { SpikesMessage } from '@heist/shared';
import type { MatchApi } from '../MatchApi';

type Strip = SpikesMessage['strips'][number];

/** Half of the way along the road (m) in which a car's wheels meet the strip. */
const REACH = 1.7;
/** Slower than this (m/s) a car is not driving over it. */
const ROLLING = 1;

/**
 * Strips of spikes across the streets (44.5): a car that drives over one goes on with flat tyres.
 * They do not reach from kerb to kerb, so there is always a way round.
 */
export class SpikeStrips {
  private readonly strips = new Map<number, Strip>();

  constructor(private readonly match: MatchApi) {}

  /** Lays a strip for one wanted player (by id), in place of the one they had. */
  lay(id: number, strip: Strip): void {
    this.strips.set(id, strip);
    this.match.broadcastJson(this.message());
  }

  lift(id: number): void {
    if (this.strips.delete(id)) this.match.broadcastJson(this.message());
  }

  message(): SpikesMessage {
    return { t: 'spikes', strips: [...this.strips.values()] };
  }

  onTick(): void {
    if (this.strips.size === 0) return;
    for (const car of this.match.garage.all()) {
      if (car.flat || car.patrol || car.ai || Math.abs(car.state.speed) < ROLLING) continue;
      for (const s of this.strips.values()) {
        const dx = car.state.x - s.x;
        const dz = car.state.z - s.z;
        const cos = Math.cos(s.yaw);
        const sin = Math.sin(s.yaw);
        const across = Math.abs(dx * cos - dz * sin);
        const along = Math.abs(dx * sin + dz * cos);
        if (along < REACH && across < s.length / 2 + car.spec.width / 2) car.flat = true;
      }
    }
  }
}
