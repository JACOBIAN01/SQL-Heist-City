import type { InterestSettings } from '@heist/shared';

/** What decides how often a viewer hears about a car. */
export interface SeenCar {
  readonly id: number;
  /** Somebody sits in it: people aim at it, so it moves as finely as people on foot do. */
  readonly occupied: boolean;
}

/**
 * How often a client hears about each car (`InterestManager` is the same for people). Traffic was
 * nearly half of what a client downloaded while every car in range was sent every tick.
 * Pattern: Strategy-ish policy object — Why: how often is decided here from config, so the match
 * only asks "now?" and tuning never touches the snapshot code.
 */
export class CarInterest {
  constructor(private readonly cfg: InterestSettings) {}

  /** Every how many ticks a car this far away (m) is sent; undefined: out of range, not at all. */
  every(car: SeenCar, distance: number): number | undefined {
    const c = this.cfg;
    if (distance > c.farRange) return undefined;
    if (car.occupied)
      return distance <= c.nearRange ? 1 : distance <= c.midRange ? c.midEvery : c.farEvery;
    if (distance <= c.trafficNearRange) return 1;
    return distance <= c.trafficMidRange ? c.trafficMidEvery : c.trafficFarEvery;
  }

  /** Whether it is this car's turn. Ids shift the turns, so cars do not all come in the same tick. */
  due(car: SeenCar, every: number, tick: number): boolean {
    return (tick + car.id) % every === 0;
  }
}
