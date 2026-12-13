import {
  groundAt,
  VehicleFlag,
  type GameMap,
  type VehicleSettings,
  type VehicleWire,
} from '@heist/shared';
import type { StreetEffects } from '../render/StreetEffects';

/** Cars further than this (m) from the camera get no effects: nobody would see them. */
const RANGE = 70;
/** Sliding sideways faster than this (m/s) smokes the tyres. */
const SMOKES_AT = 2;
/** Faster than this (m/s) over open ground raises dust. */
const DUSTS_AT = 6;
/** A car losing this much speed (m/s) between two frames hit something hard enough to spark. */
const SPARKS_AT = 4;
/** Damage smoke starts below this health (%), and turns black below that one. */
const SMOKING = 45;
const BLACK = 20;

/** Puffs a second of each kind. */
const RATE = { tyre: 26, dust: 12, exhaust: 5, engine: 9, fire: 34, wreck: 5 };

/** This far (m) off the ground a car is flying; coming down faster than this (m/s) is felt. */
const FLYING = 0.25;
const THUD_AT = 3;

/** What the effects need to know about the ground, and who hears of a landing. */
export interface Underfoot {
  readonly map: GameMap;
  /** Grass or sand at (x, z), not asphalt. */
  loose(x: number, z: number): boolean;
  onLand(car: VehicleWire, fall: number): void;
}

interface Seen {
  speed: number;
  /** How fast it was falling (m/s) while in the air; undefined with its wheels down. */
  falling: number | undefined;
  /** Fractions of a puff still owed, so rates hold at any frame rate. */
  owed: number;
}

/**
 * What cars do to the street around them, worked out from how they are drawn: smoke from sliding
 * tyres and the marks they leave, exhaust, sparks from a crash, smoke and fire from damage. Every
 * computer makes its own (nothing of this is sent), from the same car states.
 */
export class CarEffects {
  private readonly seen = new Map<number, Seen>();

  constructor(
    private readonly effects: StreetEffects,
    private readonly settings: VehicleSettings,
    private readonly ground?: Underfoot,
  ) {}

  update(
    cars: Iterable<VehicleWire>,
    viewer: { readonly x: number; readonly z: number },
    dtSeconds: number,
  ): void {
    const known = new Set<number>();
    for (const car of cars) {
      if (Math.abs(car.x - viewer.x) > RANGE || Math.abs(car.z - viewer.z) > RANGE) continue;
      known.add(car.id);
      const seen = this.seen.get(car.id) ?? { speed: car.speed, falling: undefined, owed: 0 };
      this.seen.set(car.id, seen);
      this.one(car, seen, dtSeconds);
      seen.speed = car.speed;
    }
    for (const id of this.seen.keys()) if (!known.has(id)) this.seen.delete(id);
  }

  private one(car: VehicleWire, seen: Seen, dt: number): void {
    const { effects } = this;
    const spec = this.settings.kinds[car.kind];
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const half = spec.length / 2;
    const nose = { x: car.x + fx * half * 0.75, z: car.z + fz * half * 0.75 };
    const due = (rate: number): number => {
      seen.owed += rate * dt;
      const n = Math.floor(seen.owed);
      seen.owed -= n;
      return n;
    };

    const lost = Math.abs(seen.speed - car.speed);
    if (lost >= SPARKS_AT)
      effects.sparks(nose.x, car.y + 0.6, nose.z, Math.min(24, Math.ceil(lost * 2)));

    const { ground } = this;
    const loose = ground?.loose(car.x, car.z) ?? false;
    if (ground && car.y - groundAt(ground.map, car.x, car.z) > FLYING) {
      seen.falling = -car.vy;
      effects.marks.lift(`${car.id}:-1`);
      effects.marks.lift(`${car.id}:1`);
      return;
    }
    if (seen.falling !== undefined) {
      if (seen.falling > THUD_AT) {
        if (loose)
          for (let n = 0; n < 8; n++)
            effects.dirt(car.x + fx * n * 0.4, car.y, car.z + fz * n * 0.4);
        else effects.sparks(car.x, car.y + 0.1, car.z, 10, 5);
        ground?.onLand(car, seen.falling);
      }
      seen.falling = undefined;
    }
    // Off the road the wheels throw up dirt; marks and tyre smoke belong to the asphalt.
    const sliding = !loose && Math.abs(car.slide) >= SMOKES_AT;
    if (loose && Math.abs(car.speed) > DUSTS_AT)
      for (let n = due(RATE.dust); n > 0; n--)
        effects.dirt(car.x - fx * half, car.y, car.z - fz * half);
    for (const side of spec.width > 1 ? [-1, 1] : [0]) {
      const x = car.x - fx * spec.wheelBase * 0.5 - fz * side * spec.width * 0.4;
      const z = car.z - fz * spec.wheelBase * 0.5 + fx * side * spec.width * 0.4;
      const wheel = `${car.id}:${side}`;
      if (!sliding) {
        effects.marks.lift(wheel);
        continue;
      }
      effects.marks.drag(wheel, x, z);
      for (let n = due(RATE.tyre); n > 0; n--) effects.tyreSmoke(x, z, car.y);
    }
    if (sliding) return;

    if (car.flags & VehicleFlag.Wreck) {
      for (let n = due(RATE.wreck); n > 0; n--)
        effects.engineSmoke(car.x, car.y + 0.9, car.z, true);
    } else if (car.flags & VehicleFlag.Burning) {
      for (let n = due(RATE.fire); n > 0; n--) {
        effects.flame(nose.x, car.y + 0.8, nose.z);
        if (n % 3 === 0) effects.engineSmoke(nose.x, car.y + 1.4, nose.z, true);
      }
    } else if (car.hp < SMOKING) {
      for (let n = due(RATE.engine); n > 0; n--)
        effects.engineSmoke(nose.x, car.y + 0.9, nose.z, car.hp < BLACK);
    } else if ((car.driver || car.flags & VehicleFlag.Traffic) && Math.abs(car.speed) < 6)
      for (let n = due(RATE.exhaust); n > 0; n--)
        effects.exhaust(car.x - fx * half, car.z - fz * half);
  }
}
