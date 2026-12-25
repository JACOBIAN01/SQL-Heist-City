import type { Scene } from 'three';
import type { EntityState, GameEvent, LookView, Person, Uniform } from '@heist/shared';
import { Flag, RISE_STEPS, SIM_DT, WEAPON_IDS, weaponOfFlags } from '@heist/shared';
import { SnapshotInterpolator } from '../net/SnapshotInterpolator';
import { BodyFacing } from '../game/BodyFacing';
import { createGun } from './GunModel';
import type { RiderPose } from '../vehicles/RemoteVehicles';
import type { CharacterFactory, CharacterRig } from './CharacterRig';

interface Remote {
  readonly buffer: SnapshotInterpolator;
  model: CharacterRig;
  /** What the body was made in. */
  uniform: Uniform | undefined;
  person: Person | undefined;
  /** Wire index of the gun currently drawn in the hand (0 = none). */
  weapon: number;
  name: string;
  /** Where the model was last drawn; shot trails start here. */
  position: { x: number; y: number; z: number };
  readonly moving: { vx: number; vz: number };
  flags: number;
  hp: number;
  far: boolean;
  readonly facing: BodyFacing;
  alive: boolean;
  /** Knocked off their feet, as last drawn. */
  down: boolean;
}

/** Beyond this distance (m) from the camera a player is drawn with the light body… */
const FAR_ENTER = 26;
/** …and switches back inside this one: the gap stops a player flickering at the boundary. */
const FAR_EXIT = 24;

/**
 * The server sends only what changed, so a player who stood still then moves
 * arrives after a long silence (longer than any normal update gap: even the slowest tier sends every 200 ms). Without help the blend would glide from the old
 * spot across the whole silence. If the gap exceeds this (or three of that player's usual update intervals), a "still standing"
 * sample is recorded just before the new one.
 */
const SILENCE_MS = 500;
const HOLD_BEFORE_MS = 50;

/**
 * Everyone else. Server states are buffered per player and drawn slightly in
 * the past, blended between real snapshots, so they move smoothly at any frame rate.
 */
export class RemotePlayers {
  private readonly remotes = new Map<number, Remote>();
  private readonly names = new Map<number, string>();
  private readonly uniforms = new Map<number, Uniform>();
  /** How the server says each player looks (cosmetics), kept for players drawn later. */
  private looks: ReadonlyMap<number, LookView> = new Map();

  constructor(
    private readonly scene: Scene,
    private readonly createRig: CharacterFactory,
  ) {}

  get count(): number {
    return this.remotes.size;
  }

  /** What is currently drawn, per player: for debug overlays. */
  *poses(): IterableIterator<{
    id: number;
    x: number;
    y: number;
    z: number;
    flags: number;
    hp: number;
  }> {
    for (const [id, r] of this.remotes) yield { id, ...r.position, flags: r.flags, hp: r.hp };
  }

  /** How fast a player moved when last drawn (m/s): what a fall begins with. */
  velocityOf(id: number): { readonly vx: number; readonly vz: number } | undefined {
    return this.remotes.get(id)?.moving;
  }

  positionOf(id: number): { x: number; y: number; z: number } | undefined {
    return this.remotes.get(id)?.position;
  }

  /** The gun another player holds (wire number, 0 = none), as last drawn. */
  weaponOf(id: number): number {
    return this.remotes.get(id)?.weapon ?? 0;
  }

  /** The table of looks the server sent: everyone drawn now, and anyone drawn later, wears theirs. */
  setLooks(table: Readonly<Record<string, LookView>>): void {
    this.looks = new Map(Object.entries(table).map(([id, look]) => [Number(id), look]));
    for (const [id, remote] of this.remotes) {
      const look = this.looks.get(id) ?? {};
      if (look.person !== remote.person) this.rebody(id, remote);
      else remote.model.setLook?.(look);
    }
  }

  /** What a player wears, for things that follow them (their car's paint). */
  lookOf(id: number): LookView | undefined {
    return this.looks.get(id);
  }

  /** What a guard or an officer wears; undefined for students. */
  uniformOf(id: number): Uniform | undefined {
    return this.uniforms.get(id);
  }

  /** New bodies for everybody in uniform: theirs have only just been downloaded. */
  redress(): void {
    for (const [id, remote] of this.remotes) if (remote.uniform) this.rebody(id, remote);
  }

  /** Another body in the same place. What it holds and whether it lies down follows with the next frame. */
  private rebody(id: number, remote: Remote): void {
    const before = remote.model;
    const old = before.object;
    const look = this.looks.get(id) ?? {};
    remote.uniform = this.uniforms.get(id);
    remote.person = look.person;
    remote.model = this.createRig(id, { uniform: remote.uniform, person: remote.person });
    const { object } = remote.model;
    object.position.copy(old.position);
    object.rotation.copy(old.rotation);
    object.visible = old.visible;
    this.scene.remove(old);
    before.dispose?.();
    this.scene.add(object);
    remote.model.setLook?.(look);
    remote.weapon = 0;
    remote.far = false;
    remote.down = false;
  }

  /** Which way a player's body faces as last drawn (rad). */
  facingOf(id: number): number {
    return this.remotes.get(id)?.facing.yaw ?? 0;
  }

  nameOf(id: number): string {
    return this.remotes.get(id)?.name ?? this.names.get(id) ?? `Player ${id}`;
  }

  /**
   * `serverTimeMs` is the snapshot's own timestamp (tick × tick length). `entities`
   * are the players whose state changed; `removed` left this client's area of interest.
   */
  onSnapshot(
    serverTimeMs: number,
    entities: readonly EntityState[],
    removed: readonly number[] = [],
  ): void {
    for (const e of entities) {
      const remote = this.remotes.get(e.id) ?? this.spawn(e.id);
      const before = remote.buffer.latestPose;
      if (
        before &&
        serverTimeMs - remote.buffer.latest >
          Math.max(SILENCE_MS, 3 * remote.buffer.averageIntervalMs)
      ) {
        remote.buffer.push(serverTimeMs - HOLD_BEFORE_MS, before);
      }
      remote.buffer.push(serverTimeMs, e);
    }
    for (const id of removed) this.remove(id);
  }

  onEvent(event: GameEvent): void {
    if (event.e === 'joined') {
      this.names.set(event.id, event.name);
      if (event.uniform) this.uniforms.set(event.id, event.uniform);
      else this.uniforms.delete(event.id);
      const remote = this.remotes.get(event.id);
      if (remote) {
        remote.name = event.name;
        if (remote.uniform !== event.uniform) this.rebody(event.id, remote);
      }
    } else if (event.e === 'left') {
      this.names.delete(event.id);
      this.uniforms.delete(event.id);
      this.remove(event.id);
    } else if (event.e === 'shot') {
      this.remotes.get(event.shooter)?.model.fired();
      if (event.hit !== 'miss') this.remotes.get(event.target)?.model.flinch?.();
    } else if (event.e === 'punch') {
      this.remotes.get(event.by)?.model.punch?.();
      this.remotes.get(event.target)?.model.flinch?.();
    }
  }

  bodyOf(id: number): CharacterRig | undefined {
    return this.remotes.get(id)?.model;
  }

  /** The bodies of the others, by player. */
  *bodies(): Iterable<readonly [number, CharacterRig]> {
    for (const [id, remote] of this.remotes) yield [id, remote.model];
  }

  /**
   * Poses every remote and advances animation. `serverTimeMs` is the estimated
   * server clock now; each player is drawn `baseDelayMs` behind it, or 1.5 update
   * intervals if the server updates that player less often (distant ones), so
   * they still have two snapshots to blend between instead of freezing.
   */
  update(
    serverTimeMs: number,
    dtSeconds: number,
    baseDelayMs: number,
    viewer?: { readonly x: number; readonly z: number },
    /** Players not drawn (drivers, inside their cars). */
    hidden?: ReadonlySet<number>,
    /** Players on a motorbike: drawn, on its seat. */
    riders?: ReadonlyMap<number, RiderPose>,
  ): void {
    for (const [id, remote] of this.remotes) {
      const delay = Math.max(baseDelayMs, remote.buffer.averageIntervalMs * 1.5);
      const pose = remote.buffer.sample(serverTimeMs - delay);
      if (!pose) continue;
      const alive = (pose.flags & Flag.Alive) !== 0;
      const seat = riders?.get(id);
      const at = seat ?? pose;
      remote.model.object.visible = alive && (seat !== undefined || !hidden?.has(id));
      remote.model.object.position.set(at.x, at.y, at.z);
      remote.model.ride?.(seat?.grip);
      remote.position = { x: at.x, y: at.y, z: at.z };
      if (alive) {
        remote.moving.vx = pose.vx;
        remote.moving.vz = pose.vz;
      }
      remote.flags = pose.flags;
      remote.hp = pose.hp;
      const aiming = (pose.flags & Flag.Aiming) !== 0;
      // Back from the dead somewhere else: face the new way at once instead of spinning round.
      if (alive && !remote.alive) remote.facing.reset(pose.yaw);
      if (alive && !remote.alive) remote.model.stand?.();
      remote.alive = alive;
      const down = alive && (pose.flags & Flag.Down) !== 0;
      if (down !== remote.down) {
        remote.down = down;
        if (down) remote.model.collapse?.(true);
        else remote.model.rise?.(RISE_STEPS * SIM_DT);
      }
      // On the ground they lie the way they fell.
      if (!down)
        remote.facing.update({ vx: pose.vx, vz: pose.vz, aimYaw: pose.yaw, aiming }, dtSeconds);
      remote.model.object.rotation.y = remote.facing.yaw;
      if (seat) remote.model.object.rotation.y = seat.yaw;
      if (aiming) remote.model.raise();
      remote.model.reload?.(alive && (pose.flags & Flag.Reloading) !== 0);
      remote.model.phone?.(alive && (pose.flags & Flag.Phone) !== 0);
      remote.model.setAimPitch(pose.pitch);
      remote.model.setGaze?.(pose.yaw - remote.model.object.rotation.y);
      if (viewer) {
        const d = Math.hypot(pose.x - viewer.x, pose.z - viewer.z);
        const far = d > (remote.far ? FAR_EXIT : FAR_ENTER);
        if (far !== remote.far) remote.model.setFar((remote.far = far));
      }
      remote.model.setCarrying((pose.flags & Flag.Carrying) !== 0);
      const weapon = weaponOfFlags(pose.flags);
      if (weapon !== remote.weapon) {
        remote.weapon = weapon;
        const id = WEAPON_IDS[weapon - 1];
        remote.model.holdItem(id ? createGun(id) : undefined);
      }
      remote.model.update(
        {
          speed: seat ? 0 : pose.speed,
          crouching: seat !== undefined || (pose.flags & Flag.Crouching) !== 0,
          onGround: seat !== undefined || (pose.flags & Flag.OnGround) !== 0,
          heading: seat ? 0 : remote.facing.heading,
          lean: seat?.lean ?? remote.facing.lean,
        },
        dtSeconds,
      );
    }
  }

  private spawn(id: number): Remote {
    const uniform = this.uniforms.get(id);
    const look = this.looks.get(id);
    const model = this.createRig(id, { uniform, person: look?.person });
    const remote: Remote = {
      buffer: new SnapshotInterpolator(),
      model,
      uniform,
      person: look?.person,
      weapon: 0,
      name: this.names.get(id) ?? `Player ${id}`,
      position: { x: 0, y: 0, z: 0 },
      moving: { vx: 0, vz: 0 },
      flags: 0,
      hp: 0,
      far: false,
      facing: new BodyFacing(),
      alive: true,
      down: false,
    };
    if (look) model.setLook?.(look);
    this.scene.add(remote.model.object);
    this.remotes.set(id, remote);
    return remote;
  }

  private remove(id: number): void {
    const remote = this.remotes.get(id);
    if (!remote) return;
    this.scene.remove(remote.model.object);
    remote.model.dispose?.();
    this.remotes.delete(id);
  }
}
