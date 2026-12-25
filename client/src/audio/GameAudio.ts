import {
  Flag,
  WEAPON_IDS,
  findAnchor,
  type AudioSettings,
  type GameEvent,
  type GameMap,
  type VaultView,
  type VehicleSettings,
} from '@heist/shared';
import { Ambience } from './Ambience';
import type { AudioOut, LoopHandle, Point } from './AudioEngine';
import { CarAudio, type HeardCar } from './CarAudio';
import { FootstepTracker } from './Footsteps';
import { Ground } from './Ground';
import type { SoundName } from './synth';

export type { HeardCar };

/** Somebody else, as last drawn. */
export interface HeardPlayer {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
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
  /** How dark it is, 0 to 1. */
  readonly night?: number;
  /** How many people are near enough to be heard talking. */
  readonly people?: number;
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
const OWN_STEP_VOLUME = 0.7;
/** The empty-gun click repeats no faster than this (s) while the trigger is held. */
const DRY_FIRE_GAP = 0.3;
/** Passers-by cry out at most this often (s), heard this far (m). */
const SHOUT_GAP = 0.5;
const SHOUT_RANGE = 45;
/** A gun is fired from about chest height. */
const GUN_HEIGHT = 1.4;
/** A bullet going by nearer than this (m) is heard; it flies this fast (m/s). */
const WHIZZ_RANGE = 5;
const BULLET_SPEED = 700;
/** Empty cases ring on the ground after this long (s), heard this near (m). */
const CASING_AFTER = 0.32;
const CASING_RANGE = 14;
/** A punch carries about as far as a loud footstep (m). */
const PUNCH_RANGE = 25;

interface Alarm {
  readonly loop: LoopHandle | undefined;
  readonly at: Point;
  ends: number;
}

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
  private readonly ground: Ground;
  private readonly cars: CarAudio;
  private readonly ambience: Ambience;
  private readonly alarms = new Map<string, Alarm>();
  private vaultsSeen: Map<string, number> | undefined;
  private station = 0;
  private radio: { station: number; loop: LoopHandle | undefined } | undefined;
  private lastDryFire = -Infinity;
  private lastShout = -Infinity;
  private hp: number | undefined;
  private purse: { carried: number; banked: number } | undefined;
  private listenerAt: Point = { x: 0, y: 0, z: 0 };
  private meAt: Point = { x: 0, y: 0, z: 0 };
  private readonly random: () => number;

  constructor(private readonly deps: GameAudioDeps) {
    this.random = deps.random ?? Math.random;
    this.myFeet = new FootstepTracker(deps.settings);
    this.ground = new Ground(deps.map);
    this.cars = new CarAudio(deps.out, deps.settings, deps.vehicles);
    this.ambience = new Ambience(deps.out, deps.settings, this.random);
  }

  /** Your own gun, heard at once (the server's echo of it is not played again). */
  localShot(weapon: string): void {
    this.deps.out.play(shotSound(weapon), { echo: true, rate: this.jitter(0.04) });
    this.casing(this.meAt);
  }

  /** The empty case hits the ground; on grass and carpet nobody hears it. */
  private casing(feet: Point): void {
    if (this.distance(feet) > CASING_RANGE) return;
    const on = this.ground.surfaceAt(feet.x, feet.y, feet.z);
    if (on === 'grass' || on === 'carpet') return;
    this.deps.out.play('casing', {
      at: { x: feet.x, y: feet.y, z: feet.z },
      range: CASING_RANGE,
      volume: 0.8,
      delay: CASING_AFTER * this.jitter(0.2),
      rate: this.jitter(0.08),
    });
  }

  /** A bullet that passes close by hisses at the point where it was nearest. */
  private whizz(from: Point, to: Point): void {
    const l = this.listenerAt;
    const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
    const long = Math.hypot(dx, dy, dz);
    if (long < WHIZZ_RANGE) return;
    const t = ((l.x - from.x) * dx + (l.y - from.y) * dy + (l.z - from.z) * dz) / long ** 2;
    // Fired past you, not beside you, and not stopped before it got here.
    if (t * long < WHIZZ_RANGE || t > 1) return;
    const at = { x: from.x + dx * t, y: from.y + dy * t, z: from.z + dz * t };
    const d = this.distance(at);
    if (d > WHIZZ_RANGE) return;
    this.deps.out.play('whizz', {
      at,
      volume: 1 - (0.6 * d) / WHIZZ_RANGE,
      delay: (t * long) / BULLET_SPEED,
      rate: this.jitter(0.12),
    });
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
    this.casing(from);
    this.whizz(
      { x: from.x, y: from.y + GUN_HEIGHT, z: from.z },
      { x: event.endX, y: event.endY, z: event.endZ },
    );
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
    const { out } = this.deps;
    this.time += frame.dt;
    const ear = (this.listenerAt = frame.listener.at);
    this.meAt = frame.me;
    out.setListener(frame.listener.at, frame.listener.forward, frame.listener.up);
    this.radioSound(frame.me.driving && frame.me.alive);
    this.footsteps(frame);
    this.cars.update(frame.cars, ear, frame.dt);
    this.alarmBells();
    this.ambience.update(
      {
        rain: Math.max(0, Math.min(1, frame.rain ?? 0)),
        night: frame.night ?? 0,
        country: this.ground.countryAt(ear.x, ear.z),
        indoors: this.ground.floorAt(ear) !== undefined,
        people: frame.people ?? 0,
      },
      ear,
      frame.dt,
    );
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
    const surface = this.ground.surfaceAt(at.x, at.y, at.z);
    this.deps.out.play(`step-${surface}`, {
      at,
      ...(range !== undefined ? { range } : {}),
      volume: volume * (crouching ? this.deps.settings.crouchStepVolume : 1),
      rate: this.jitter(0.06),
    });
  }

  /** The nearest helicopter, if one is in the air. */
  rotor(at: Point | undefined): void {
    this.cars.rotor(at, this.listenerAt);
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
