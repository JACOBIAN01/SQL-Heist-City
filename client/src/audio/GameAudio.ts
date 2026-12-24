import {
  Flag,
  WEAPON_IDS,
  findAnchor,
  type AudioSettings,
  type GameEvent,
  type GameMap,
  type VaultView,
  type VehicleKind,
  type VehicleSettings,
  VehicleFlag,
} from '@heist/shared';
import type { AudioOut, LoopHandle, Point } from './AudioEngine';
import { FootstepTracker, surfaceAt } from './Footsteps';
import type { SoundName } from './synth';

/** Somebody else, as last drawn. */
export interface HeardPlayer {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly flags: number;
}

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

/** Everything audio needs to know about one frame. */
export interface HearingFrame {
  readonly dt: number;
  readonly listener: { readonly at: Point; readonly forward: Point; readonly up: Point };
  readonly me: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly onGround: boolean;
    readonly crouching: boolean;
    readonly alive: boolean;
    readonly driving: boolean;
  };
  readonly others: Iterable<HeardPlayer>;
  /** Players at the wheel (no footsteps: they sit in their cars). */
  readonly drivers: ReadonlySet<number>;
  readonly cars: Iterable<HeardCar>;
  /** How hard it is raining, 0 to 1 (Phase 29.5). */
  readonly rain?: number;
}

export interface GameAudioDeps {
  readonly out: AudioOut;
  readonly settings: AudioSettings;
  readonly vehicles: VehicleSettings;
  readonly map: GameMap;
  readonly myId: () => number;
  readonly positionOf: (id: number) => Point | undefined;
  /** Which gun another player holds (wire number, 0 = none). */
  readonly weaponOf: (id: number) => number;
  readonly random?: () => number;
}

/** Your own footsteps, a little under everyone else's so they do not tire. */
const OWN_STEP_VOLUME = 0.55;
/** Engine pitch: idle playback rate, and how much higher at top speed. */
const ENGINE_IDLE_RATE = 0.75;
const ENGINE_RATE_SPAN = 1.6;
/** Tyres howl when the car slides faster than this (m/s). */
const SKID_FROM = 2.5;
/** Heavier impacts (m/s lost) give a full-volume crash. */
const CRASH_FULL = 12;
/** The empty-gun click repeats no faster than this (s) while the trigger is held. */
const DRY_FIRE_GAP = 0.3;
/** Passers-by cry out at most this often (s), heard this far (m). */
const SHOUT_GAP = 0.5;
const SHOUT_RANGE = 45;
/** A helicopter: how far it is heard (m), how loud near by, and its blades' beats a second. */
const ROTOR_RANGE = 140;
const ROTOR_REACH = 30;
const ROTOR_BEATS = 9;
/** Far-off sirens: how far away (m), how loud and how long (s). */
const SIREN_DISTANCE = 140;
const SIREN_REACH = 60;
const SIREN_VOLUME = 0.6;
const SIREN_SECONDS = 9;
/** A gun is fired from about chest height. */
const GUN_HEIGHT = 1.4;
/** A punch carries about as far as a loud footstep (m). */
const PUNCH_RANGE = 25;

interface Alarm {
  readonly loop: LoopHandle | undefined;
  readonly at: Point;
  ends: number;
}

/** Rain is a hiss, so it can be a lot louder than the wind for the same feel. */
const RAIN_GAIN = 3;
/** Stations on the car radio. */
const RADIO_STATIONS = 3;

/**
 * What the game sounds like: turns game facts (shots, steps, cars, vaults,
 * cash) into sounds at the right place and loudness.
 * Pattern: Mediator — Why: combat, movement, cars and the heist each report
 * what happened in their own terms; this one place decides what is heard,
 * so none of them knows about audio and the sounds can be retuned alone.
 */
export class GameAudio {
  private time = 0;
  private readonly myFeet: FootstepTracker;
  private readonly feet = new Map<number, FootstepTracker>();
  private readonly engines = new Map<number, LoopHandle>();
  private readonly carLoops = new Map<'skid' | 'siren', LoopHandle>();
  private readonly carSpeeds = new Map<number, number>();
  private readonly alarms = new Map<string, Alarm>();
  private vaultsSeen: Map<string, number> | undefined;
  private wind: LoopHandle | undefined;
  private rain: LoopHandle | undefined;
  private station = 0;
  private radio: { station: number; loop: LoopHandle | undefined } | undefined;
  private siren: { loop: LoopHandle | undefined; ends: number } | undefined;
  private nextSiren: number;
  private lastDryFire = -Infinity;
  private lastShout = -Infinity;
  private rotorLoop: LoopHandle | undefined;
  private hp: number | undefined;
  private purse: { carried: number; banked: number } | undefined;
  private listenerAt: Point = { x: 0, y: 0, z: 0 };
  private readonly random: () => number;

  constructor(private readonly deps: GameAudioDeps) {
    this.random = deps.random ?? Math.random;
    this.myFeet = new FootstepTracker(deps.settings);
    this.nextSiren = this.sirenGap();
  }

  /** Your own gun, heard at once (the server's echo of it is not played again). */
  localShot(weapon: string): void {
    this.deps.out.play(shotSound(weapon), { echo: true, rate: this.jitter(0.04) });
  }

  /** Trigger pulled on an empty gun. */
  dryFire(): void {
    if (this.time - this.lastDryFire < DRY_FIRE_GAP) return;
    this.lastDryFire = this.time;
    this.deps.out.play('dry-fire');
  }

  /** Your magazine comes out (true) or the new one clicks in. */
  reload(changing: boolean): void {
    this.deps.out.play('dry-fire', { rate: changing ? 0.75 : 1.15 });
  }

  /** A passer-by cries out; every voice is the same one, higher or lower. */
  shout(x: number, z: number): void {
    if (this.time - this.lastShout < SHOUT_GAP) return;
    this.lastShout = this.time;
    this.deps.out.play('shout', {
      rate: 0.8 + this.random() * 0.6,
      at: { x, y: GUN_HEIGHT, z },
      range: SHOUT_RANGE,
    });
  }

  /** A fist landed: a dull thud where it happened (a miss makes no sound worth hearing). */
  private punched(event: Extract<GameEvent, { e: 'punch' }>): void {
    if (event.target === 0) return;
    const me = this.deps.myId();
    const near = event.by === me || event.target === me;
    const at = near ? undefined : this.deps.positionOf(event.target);
    if (!near && !at) return;
    this.deps.out.play('hit', {
      rate: 0.55 * this.jitter(0.08),
      ...(at ? { at: { x: at.x, y: at.y + GUN_HEIGHT, z: at.z }, range: PUNCH_RANGE } : {}),
    });
  }

  /** A car came down from a jump: the whole weight on its springs, harder the faster it fell. */
  landed(at: { x: number; y: number; z: number }, fall: number): void {
    this.deps.out.play('crash', {
      volume: Math.min(0.5, 0.12 + fall * 0.03),
      rate: 0.5 * this.jitter(0.08),
      at,
      range: this.deps.settings.crashRange,
    });
  }

  onEvent(event: GameEvent): void {
    if (event.e === 'punch') this.punched(event);
    if (event.e === 'blast')
      this.deps.out.play('explosion', {
        at: { x: event.x, y: event.y, z: event.z },
        range: this.deps.settings.shotRange,
        reach: this.deps.settings.blastReach,
        echo: true,
      });
    if (event.e !== 'shot') return;
    if (event.shooter === this.deps.myId()) {
      if (event.hit !== 'miss') this.deps.out.play('hit', { rate: event.hit === 'head' ? 1.3 : 1 });
      return;
    }
    const from = this.deps.positionOf(event.shooter);
    if (!from) return;
    const weapon = WEAPON_IDS[this.deps.weaponOf(event.shooter) - 1] ?? 'pistol';
    this.deps.out.play(shotSound(weapon), {
      at: { x: from.x, y: from.y + GUN_HEIGHT, z: from.z },
      range: this.deps.settings.shotRange,
      reach: this.deps.settings.shotReach,
      echo: true,
      rate: this.jitter(0.04),
    });
  }

  /** Your own health from the server: losing some hurts. */
  onHealth(hp: number, alive: boolean): void {
    if (this.hp !== undefined && hp < this.hp && alive) this.deps.out.play('hurt');
    this.hp = hp;
  }

  /** Cash picked up or banked. */
  onPurse(carried: number, banked: number): void {
    const before = this.purse;
    this.purse = { carried, banked };
    if (!before) return;
    if (banked > before.banked) this.deps.out.play('bank');
    else if (carried > before.carried) this.deps.out.play('cash');
  }

  /** Vault progress: a newly cracked lock sets that bank's alarm ringing. */
  onVaults(vaults: readonly VaultView[]): void {
    const seen = this.vaultsSeen;
    this.vaultsSeen = new Map(vaults.map((v) => [v.id, v.opened]));
    if (!seen) return; // what was already open when we joined is not news
    for (const vault of vaults) {
      if (vault.opened <= (seen.get(vault.id) ?? 0)) continue;
      this.ring(vault.id);
      // The door itself: a lock giving way, or the whole door swinging open.
      const at = this.consoleOf(vault.id);
      if (at)
        this.deps.out.play(vault.opened >= vault.locks ? 'vault-open' : 'vault-crack', {
          at,
          range: this.deps.settings.crashRange,
          reach: this.deps.settings.crashReach,
        });
    }
  }

  /** Thunder, heard all over the city. */
  thunder(volume: number, near: boolean): void {
    this.deps.out.play(near ? 'thunder' : 'thunder-far', {
      volume: volume * 0.9,
      rate: 0.85 + this.random() * 0.3,
    });
  }

  update(frame: HearingFrame): void {
    const { out, settings } = this.deps;
    this.time += frame.dt;
    this.listenerAt = frame.listener.at;
    out.setListener(frame.listener.at, frame.listener.forward, frame.listener.up);
    const wind = (this.wind ??= out.loop('wind', { volume: settings.ambienceVolume }));
    const wet = Math.max(0, Math.min(1, frame.rain ?? 0));
    if (wet > 0.02) {
      this.rain ??= out.loop('rain', { volume: 0 });
      this.rain?.setVolume(settings.ambienceVolume * RAIN_GAIN * wet);
      // A storm also blows harder.
      wind?.setVolume(settings.ambienceVolume * (1 + wet));
    } else if (this.rain) {
      this.rain.stop();
      this.rain = undefined;
      wind?.setVolume(settings.ambienceVolume);
    }
    this.radioSound(frame.me.driving && frame.me.alive);
    this.footsteps(frame);
    this.carSounds(frame.cars);
    this.alarmBells();
    this.distantSirens();
  }

  /** The next station on the car radio (0 is off, then 1…3 and round); the dial keeps its place between drives. */
  nextStation(): number {
    this.station = (this.station + 1) % (RADIO_STATIONS + 1);
    return this.station;
  }

  /** Plays the chosen station while you are at the wheel, and stops when you step out. */
  private radioSound(inCar: boolean): void {
    const { out, settings } = this.deps;
    const want = inCar ? this.station : 0;
    if (this.radio && this.radio.station !== want) {
      this.radio.loop?.stop();
      this.radio = undefined;
    }
    if (want > 0 && !this.radio) {
      const name = `radio-${want}` as 'radio-1' | 'radio-2' | 'radio-3';
      this.radio = { station: want, loop: out.loop(name, { volume: settings.radioVolume }) };
    }
  }

  private footsteps(frame: HearingFrame): void {
    const { settings } = this.deps;
    const me = frame.me;
    if (me.alive && !me.driving && this.myFeet.update(me.x, me.z, me.onGround, frame.dt)) {
      this.step(me, me.crouching, OWN_STEP_VOLUME, undefined);
    }
    const heard = new Set<number>();
    for (const p of frame.others) {
      if ((p.flags & Flag.Alive) === 0 || frame.drivers.has(p.id)) continue;
      if (this.distance(p) > settings.footstepRange) continue;
      heard.add(p.id);
      let tracker = this.feet.get(p.id);
      if (!tracker) this.feet.set(p.id, (tracker = new FootstepTracker(settings)));
      const onGround = (p.flags & Flag.OnGround) !== 0;
      if (tracker.update(p.x, p.z, onGround, frame.dt))
        this.step(p, (p.flags & Flag.Crouching) !== 0, 1, settings.footstepRange);
    }
    // Out of earshot: forget them, so they start afresh when back.
    for (const id of this.feet.keys()) if (!heard.has(id)) this.feet.delete(id);
  }

  private step(at: Point, crouching: boolean, volume: number, range: number | undefined): void {
    const surface = surfaceAt(this.deps.map, at.x, at.y, at.z);
    this.deps.out.play(`step-${surface}`, {
      at,
      ...(range !== undefined ? { range } : {}),
      volume: volume * (crouching ? this.deps.settings.crouchStepVolume : 1),
      rate: this.jitter(0.06),
    });
  }

  /** Running engines (the nearest few), and a crash when a car suddenly loses speed. */
  private carSounds(cars: Iterable<HeardCar>): void {
    const { out, settings, vehicles } = this.deps;
    const running: { car: HeardCar; d: number }[] = [];
    const known = new Set<number>();
    let skidding: { car: HeardCar; d: number } | undefined;
    let wailing: { car: HeardCar; d: number } | undefined;
    for (const car of cars) {
      known.add(car.id);
      const at = { x: car.x, y: 0.6, z: car.z };
      const d = this.distance(at);
      if (Math.abs(car.slide) > SKID_FROM && d < (skidding?.d ?? settings.engineRange))
        skidding = { car, d };
      if (car.flags & VehicleFlag.Siren && d < (wailing?.d ?? settings.alarmRange))
        wailing = { car, d };
      const last = this.carSpeeds.get(car.id);
      this.carSpeeds.set(car.id, car.speed);
      const lost =
        last === undefined
          ? 0
          : Math.sign(last) !== Math.sign(car.speed) && car.speed !== 0
            ? Math.abs(last - car.speed)
            : Math.abs(last) - Math.abs(car.speed);
      if (lost >= settings.crashSpeedDrop && d <= settings.crashRange)
        out.play('crash', {
          at,
          range: settings.crashRange,
          reach: settings.crashReach,
          volume: Math.min(1, lost / CRASH_FULL),
        });
      if ((car.driver !== 0 || car.speed !== 0) && d <= settings.engineRange)
        running.push({ car, d });
    }
    for (const id of this.carSpeeds.keys()) if (!known.has(id)) this.carSpeeds.delete(id);
    this.nearestLoop('skid', skidding?.car, settings.engineRange, settings.engineReach);
    this.nearestLoop('siren', wailing?.car, settings.alarmRange, settings.alarmReach);
    running.sort((a, b) => a.d - b.d);
    const loud = new Set(running.slice(0, settings.maxEngines).map((r) => r.car.id));
    for (const [id, loop] of this.engines)
      if (!loud.has(id)) {
        loop.stop();
        this.engines.delete(id);
      }
    for (const { car } of running) {
      if (!loud.has(car.id)) continue;
      const at = { x: car.x, y: 0.6, z: car.z };
      const pace = Math.min(1, Math.abs(car.speed) / vehicles.kinds[car.kind].maxSpeed);
      let loop = this.engines.get(car.id);
      if (!loop) {
        loop = out.loop('engine', {
          at,
          range: settings.engineRange,
          reach: settings.engineReach,
          volume: 0.5,
        });
        if (!loop) continue;
        this.engines.set(car.id, loop);
      }
      loop.move(at);
      loop.setRate(ENGINE_IDLE_RATE + ENGINE_RATE_SPAN * pace);
      loop.setVolume(0.5 + 0.5 * pace);
    }
  }

  /** The nearest helicopter: an engine chopped up by its blades. */
  rotor(at: Point | undefined): void {
    if (!at || this.distance(at) > ROTOR_RANGE) {
      this.rotorLoop?.stop();
      this.rotorLoop = undefined;
      return;
    }
    const spot = { x: at.x, y: at.y, z: at.z };
    this.rotorLoop ??= this.deps.out.loop('engine', {
      at: spot,
      range: ROTOR_RANGE,
      reach: ROTOR_REACH,
      volume: 0.5,
    });
    this.rotorLoop?.move(spot);
    this.rotorLoop?.setRate(0.62);
    this.rotorLoop?.setVolume(0.35 + 0.5 * Math.abs(Math.sin(this.time * Math.PI * ROTOR_BEATS)));
  }

  /** One loop of a kind at a time, on the nearest car making it. */
  private nearestLoop(
    name: 'skid' | 'siren',
    car: HeardCar | undefined,
    range: number,
    reach: number,
  ): void {
    const playing = this.carLoops.get(name);
    if (!car) {
      playing?.stop();
      this.carLoops.delete(name);
      return;
    }
    const at = { x: car.x, y: 0.6, z: car.z };
    if (playing) playing.move(at);
    else {
      const loop = this.deps.out.loop(name, { at, range, reach, volume: 0.6 });
      if (loop) this.carLoops.set(name, loop);
    }
  }

  /** Where a vault's door is heard from: its console, at head height. */
  private consoleOf(vaultId: string): { x: number; y: number; z: number } | undefined {
    const spec = this.deps.map.vaults?.find((v) => v.id === vaultId);
    const anchor = spec ? findAnchor(this.deps.map, spec.consoleId) : undefined;
    return anchor ? { x: anchor.x, y: anchor.y + 1.5, z: anchor.z } : undefined;
  }

  private ring(vaultId: string): void {
    const ends = this.time + this.deps.settings.alarmSeconds;
    const ringing = this.alarms.get(vaultId);
    if (ringing) {
      ringing.ends = ends;
      return;
    }
    const spec = this.deps.map.vaults?.find((v) => v.id === vaultId);
    const anchor = spec ? findAnchor(this.deps.map, spec.consoleId) : undefined;
    if (!anchor) return;
    const at = { x: anchor.x, y: anchor.y + 2, z: anchor.z };
    const loop = this.deps.out.loop('alarm', {
      at,
      range: this.deps.settings.alarmRange,
      reach: this.deps.settings.alarmReach,
      volume: this.alarmVolume(at),
    });
    this.alarms.set(vaultId, { loop, at, ends });
  }

  private alarmBells(): void {
    for (const [id, alarm] of this.alarms) {
      if (this.time >= alarm.ends) {
        alarm.loop?.stop();
        this.alarms.delete(id);
      } else alarm.loop?.setVolume(this.alarmVolume(alarm.at));
    }
  }

  /** Panners never fall fully silent; out of range the bell is turned right down. */
  private alarmVolume(at: Point): number {
    return this.distance(at) <= this.deps.settings.alarmRange ? 1 : 0;
  }

  /** Now and then a siren somewhere far off in the city, passing by. */
  private distantSirens(): void {
    if (this.siren && this.time >= this.siren.ends) {
      this.siren.loop?.stop();
      this.siren = undefined;
    }
    if (this.time < this.nextSiren) return;
    this.nextSiren = this.time + this.sirenGap();
    const angle = this.random() * Math.PI * 2;
    const l = this.listenerAt;
    const at = {
      x: l.x + Math.cos(angle) * SIREN_DISTANCE,
      y: 2,
      z: l.z + Math.sin(angle) * SIREN_DISTANCE,
    };
    this.siren?.loop?.stop();
    this.siren = {
      loop: this.deps.out.loop('siren', { at, reach: SIREN_REACH, volume: SIREN_VOLUME }),
      ends: this.time + SIREN_SECONDS,
    };
  }

  private sirenGap(): number {
    const { sirenMinSeconds: min, sirenMaxSeconds: max } = this.deps.settings;
    return min + this.random() * Math.max(0, max - min);
  }

  private distance(at: Point): number {
    const l = this.listenerAt;
    return Math.hypot(at.x - l.x, at.y - l.y, at.z - l.z);
  }

  /** A playback rate within ±`amount` of 1, so repeated sounds are never identical. */
  private jitter(amount: number): number {
    return 1 + (this.random() * 2 - 1) * amount;
  }
}

function shotSound(weapon: string): SoundName {
  return (WEAPON_IDS as readonly string[]).includes(weapon)
    ? (`shot-${weapon}` as SoundName)
    : 'shot-pistol';
}
