import {
  VehicleFlag,
  type AudioSettings,
  type VehicleKind,
  type VehicleSettings,
} from '@heist/shared';
import type { AudioOut, LoopHandle, Point } from './AudioEngine';

/** A car, as last known. */
export interface HeardCar {
  readonly id: number;
  readonly kind: VehicleKind;
  readonly x: number;
  readonly z: number;
  readonly speed: number;
  readonly driver: number;
  /** Sideways (m/s): sliding tyres howl. */
  readonly slide: number;
  /** {@link VehicleFlag} bits. */
  readonly flags: number;
}

/** What each kind of car sounds like: how high it sings, and how many gears it goes through. */
const VOICES: Readonly<Record<VehicleKind, { pitch: number; gears: number }>> = {
  sedan: { pitch: 1, gears: 5 },
  sports: { pitch: 1.15, gears: 6 },
  suv: { pitch: 0.78, gears: 5 },
  motorbike: { pitch: 1.55, gears: 6 },
};
/** Blows a second: idling, and how many more at full revs. The two recordings hold 40 and 120. */
const IDLE = 27;
const FULL = 175;
const LOW_LOOP = 40;
const HIGH_LOOP = 120;
/** Changing up, the revs fall to this share of full; pulling away they start from idle. */
const AFTER_SHIFT = 0.45;
/** How quickly revs follow the car (per second). */
const REV_SPEED = 7;
/** Metres a second, and the fastest approach that still counts (a teleport is faster). */
const SPEED_OF_SOUND = 343;
const FASTEST = 70;
/** Tyres howl when the car slides faster than this (m/s). */
const SKID_FROM = 2.5;
/** Heavier impacts (m/s lost) give a full-volume crash. */
const CRASH_FULL = 12;
/** A helicopter: how far it is heard (m), how loud near by, and its blades' beats a second. */
const ROTOR_RANGE = 140;
const ROTOR_REACH = 30;
const ROTOR_BEATS = 9;
/** Cars are heard from about the height of their bonnet. */
const CAR_HEIGHT = 0.6;

/** How hard an engine turns (0 to 1) at a share of its top speed, going up through its gears. */
export function revsAt(pace: number, gears: number): number {
  const p = Math.max(0, Math.min(1, pace)) * gears;
  const gear = Math.min(gears - 1, Math.floor(p));
  const from = gear === 0 ? 0 : AFTER_SHIFT;
  return from + (1 - from) * (p - gear);
}

const smooth = (from: number, to: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** One running car: a slow and a fast engine loop, one fading into the other, and its tyres. */
interface Running {
  readonly low: LoopHandle | undefined;
  readonly high: LoopHandle | undefined;
  readonly tyres: LoopHandle | undefined;
  revs: number;
  /** Falls as it drives away, rises as it comes: 1 when it keeps its distance. */
  doppler: number;
  distance: number;
}

/**
 * What cars sound like: engines through their gears, tyres, howls, sirens and crashes, for the
 * nearest few; and the police helicopter.
 */
export class CarAudio {
  private time = 0;
  private readonly running = new Map<number, Running>();
  private readonly loops = new Map<'skid' | 'siren', LoopHandle>();
  private readonly speeds = new Map<number, number>();
  private blades: LoopHandle | undefined;

  constructor(
    private readonly out: AudioOut,
    private readonly settings: AudioSettings,
    private readonly vehicles: VehicleSettings,
  ) {}

  update(cars: Iterable<HeardCar>, ear: Point, dt: number): void {
    const { settings } = this;
    this.time += dt;
    const engines: { car: HeardCar; d: number }[] = [];
    const known = new Set<number>();
    let skidding: { car: HeardCar; d: number } | undefined;
    let wailing: { car: HeardCar; d: number } | undefined;
    for (const car of cars) {
      known.add(car.id);
      const at = spot(car);
      const d = metres(at, ear);
      if (Math.abs(car.slide) > SKID_FROM && d < (skidding?.d ?? settings.engineRange))
        skidding = { car, d };
      if (car.flags & VehicleFlag.Siren && d < (wailing?.d ?? settings.alarmRange))
        wailing = { car, d };
      const lost = this.speedLost(car);
      if (lost >= settings.crashSpeedDrop && d <= settings.crashRange)
        this.out.play('crash', {
          at,
          range: settings.crashRange,
          reach: settings.crashReach,
          volume: Math.min(1, lost / CRASH_FULL),
        });
      if ((car.driver !== 0 || car.speed !== 0) && d <= settings.engineRange)
        engines.push({ car, d });
    }
    for (const id of this.speeds.keys()) if (!known.has(id)) this.speeds.delete(id);
    this.nearest('skid', skidding?.car, settings.engineRange, settings.engineReach);
    this.nearest('siren', wailing?.car, settings.alarmRange, settings.alarmReach);
    engines.sort((a, b) => a.d - b.d);
    engines.length = Math.min(engines.length, settings.maxEngines);
    for (const [id, car] of this.running)
      if (!engines.some((e) => e.car.id === id)) {
        for (const loop of [car.low, car.high, car.tyres]) loop?.stop();
        this.running.delete(id);
      }
    for (const { car, d } of engines) this.drive(car, d, dt);
  }

  /** The nearest helicopter: an engine chopped up by its blades. */
  rotor(at: Point | undefined, ear: Point): void {
    if (!at || metres(at, ear) > ROTOR_RANGE) {
      this.blades?.stop();
      this.blades = undefined;
      return;
    }
    const here = { x: at.x, y: at.y, z: at.z };
    this.blades ??= this.out.loop('engine', {
      at: here,
      range: ROTOR_RANGE,
      reach: ROTOR_REACH,
      volume: 0.5,
    });
    this.blades?.move(here);
    this.blades?.setRate(0.62);
    this.blades?.setVolume(0.35 + 0.5 * Math.abs(Math.sin(this.time * Math.PI * ROTOR_BEATS)));
  }

  private drive(car: HeardCar, d: number, dt: number): void {
    const { out, settings } = this;
    const at = spot(car);
    let r = this.running.get(car.id);
    if (!r) {
      const where = { at, range: settings.engineRange, reach: settings.engineReach, volume: 0 };
      r = {
        low: out.loop('engine', where),
        high: out.loop('engine-high', where),
        tyres: out.loop('rolling', where),
        revs: 0,
        doppler: 1,
        distance: d,
      };
      this.running.set(car.id, r);
    }
    const voice = VOICES[car.kind];
    const pace = Math.min(1, Math.abs(car.speed) / this.vehicles.kinds[car.kind].maxSpeed);
    const follow = Math.min(1, dt * REV_SPEED);
    r.revs += (revsAt(pace, voice.gears) - r.revs) * follow;
    const away = dt > 0 ? (d - r.distance) / dt : 0;
    r.distance = d;
    const heard = Math.abs(away) < FASTEST ? SPEED_OF_SOUND / (SPEED_OF_SOUND + away) : 1;
    r.doppler += (heard - r.doppler) * follow;

    const blows = (IDLE + FULL * r.revs) * voice.pitch * r.doppler;
    const fast = smooth(0.2, 0.6, r.revs);
    const loud = 0.4 + 0.5 * r.revs;
    r.low?.move(at);
    r.low?.setRate(blows / LOW_LOOP);
    r.low?.setVolume(loud * Math.sqrt(1 - fast));
    r.high?.move(at);
    r.high?.setRate(blows / HIGH_LOOP);
    r.high?.setVolume(loud * Math.sqrt(fast) * 0.55);
    r.tyres?.move(at);
    r.tyres?.setRate((0.7 + 0.7 * pace) * r.doppler);
    r.tyres?.setVolume(0.55 * pace);
  }

  /** How much speed (m/s) a car lost since the last look: hitting something, not braking. */
  private speedLost(car: HeardCar): number {
    const last = this.speeds.get(car.id);
    this.speeds.set(car.id, car.speed);
    if (last === undefined) return 0;
    if (Math.sign(last) !== Math.sign(car.speed) && car.speed !== 0)
      return Math.abs(last - car.speed);
    return Math.abs(last) - Math.abs(car.speed);
  }

  /** One loop of a kind at a time, on the nearest car making it. */
  private nearest(
    name: 'skid' | 'siren',
    car: HeardCar | undefined,
    range: number,
    reach: number,
  ): void {
    const playing = this.loops.get(name);
    if (!car) {
      playing?.stop();
      this.loops.delete(name);
      return;
    }
    const at = spot(car);
    if (playing) playing.move(at);
    else {
      const loop = this.out.loop(name, { at, range, reach, volume: 0.6 });
      if (loop) this.loops.set(name, loop);
    }
  }
}

const spot = (car: HeardCar): Point => ({ x: car.x, y: CAR_HEIGHT, z: car.z });
const metres = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
