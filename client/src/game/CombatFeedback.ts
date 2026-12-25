import {
  CAR_EYE_HEIGHT,
  Flag,
  SIM_DT,
  aimDirection,
  aimOrigin,
  hasButton,
  Button,
  rayCar,
  raycastMap,
  type CarFootprint,
  type CombatSettings,
  type GameEvent,
  type GameMap,
  type InputCommand,
  type MovementSettings,
  type SelfState,
  seqNewer,
  weaponFromWire,
  type Vec3,
  type WeaponSpec,
} from '@heist/shared';
import type { HudView } from '../ui/hud/Hud';

export interface TracerSink {
  add(from: Vec3, to: Vec3): void;
}

export interface CombatFeedbackDeps {
  readonly hud: HudView;
  readonly tracers: TracerSink;
  readonly map: GameMap;
  readonly movement: MovementSettings;
  readonly combat: CombatSettings;
  /** The guns' numbers as the server sent them; without it, the shared defaults in `combat`. */
  readonly weapons?: { get(id: string | undefined): WeaponSpec | undefined };
  /** The local player fired a shot (to play the aim and recoil animation, and the bang). */
  readonly onLocalShot?: (weapon: string) => void;
  /** The local player swung a fist (nothing in hand). */
  readonly onLocalPunch?: () => void;
  /** The local player pulled the trigger on an empty gun. */
  readonly onDryFire?: () => void;
  /** The magazine is being changed (true), or the new one is in (false). */
  readonly onReload?: (changing: boolean) => void;
  /**
   * A bullet, anybody's, stopped here; `person` when it was somebody that stopped it. `from`: the
   * barrel it came out of, when that is known.
   */
  readonly onImpact?: (end: Vec3, person: boolean, from: Vec3 | undefined, shooter: number) => void;
  readonly myId: () => number;
  readonly myName: () => string;
  readonly nameOf: (id: number) => string;
  /** Cars, which stop bullets. */
  readonly cars?: () => Iterable<CarFootprint>;
  /** The end of somebody's barrel, your own included, if their gun is up. */
  readonly muzzleOf?: (id: number) => Vec3 | undefined;
  /** Last drawn position of another player, to start their trail from. */
  readonly positionOf: (id: number) => Vec3 | undefined;
}

/**
 * Turns server facts (snapshots, shot/kill events) and the player's own fire
 * into what you see and hear about combat. It only presents: damage, hits and
 * kills were already decided by the server.
 */
export class CombatFeedback {
  private hp: number | undefined;
  private alive = true;
  private diedAt = 0;
  private cooldown = 0;
  /** Gun in hand (from the server) and the fire commands the server has not acknowledged yet. */
  private weaponId: string | undefined;
  private ammo = 0;
  private spare = 0;
  private reloading = false;
  private inFlight: number[] = [];

  private map: GameMap;

  constructor(private readonly deps: CombatFeedbackDeps) {
    this.map = deps.map;
  }

  setMap(map: GameMap): void {
    this.map = map;
  }

  get isAlive(): boolean {
    return this.alive;
  }

  onSnapshot(self: SelfState, nowSeconds: number, ackSeq = 0): void {
    const { hud, combat } = this.deps;
    const alive = (self.flags & Flag.Alive) !== 0;
    if (this.hp !== undefined && self.hp < this.hp) hud.flashDamage();
    this.hp = self.hp;
    hud.setHealth(self.hp, combat.maxHp);
    this.weaponId = weaponFromWire(self.weapon);
    this.ammo = self.ammo;
    this.inFlight = this.inFlight.filter((seq) => seqNewer(seq, ackSeq));
    this.spare = self.spare ?? 0;
    const reloading = alive && (self.flags & Flag.Reloading) !== 0;
    if (reloading !== this.reloading) {
      this.reloading = reloading;
      // Also ends when the gun is put away; only a filled magazine is worth hearing.
      if (reloading || self.ammo > 0) this.deps.onReload?.(reloading);
    }
    hud.setAmmo(self.ammo, this.spare, reloading);
    hud.setProtected((self.flags & Flag.Protected) !== 0 && alive);

    if (!alive && this.alive) this.diedAt = nowSeconds;
    this.alive = alive;
    hud.setDead(!alive, combat.respawnDelaySec - (nowSeconds - this.diedAt));
  }

  /** Called for each command the player simulates: draws the player's own trail immediately. */
  onLocalCommand(
    command: InputCommand,
    body: { x: number; y: number; z: number; crouching: boolean; down?: number },
    /** Firing out of a car: its state, and the guns that fit through its window. */
    car?: {
      readonly state: unknown;
      readonly x: number;
      readonly z: number;
      readonly guns: readonly string[];
    },
  ): void {
    const id = this.weaponId;
    const weapon = this.deps.weapons
      ? this.deps.weapons.get(id)
      : id
        ? this.deps.combat.weapons[id]
        : undefined;
    this.cooldown = Math.max(0, this.cooldown - SIM_DT);
    if (!this.alive || body.down) return;
    if (!hasButton(command.buttons, Button.Fire) || this.cooldown > 1e-9) return;
    if (car && !car.guns.includes(id ?? '')) return;
    if (!id) {
      this.cooldown += this.deps.combat.melee.cooldownSec;
      this.deps.onLocalPunch?.();
      return;
    }
    if (!weapon || this.reloading) return;
    // Rounds the server will have left once the shots still on their way arrive: none, no trail.
    if (this.ammo - this.inFlight.length <= 0) {
      // With a magazine in reserve the server is already changing it.
      if (this.spare === 0) this.deps.onDryFire?.();
      return;
    }
    this.inFlight.push(command.seq);
    this.deps.onLocalShot?.(id ?? '');
    this.cooldown += 60 / weapon.rpm;

    const origin = car
      ? { x: car.x, y: CAR_EYE_HEIGHT, z: car.z }
      : aimOrigin(body, command.yaw, this.deps.movement);
    const dir = aimDirection(command.yaw, command.pitch);
    const wall = raycastMap(
      this.map,
      origin.x,
      origin.y,
      origin.z,
      dir.x,
      dir.y,
      dir.z,
      weapon.range,
    );
    let length = wall ?? weapon.range;
    for (const other of this.deps.cars?.() ?? []) {
      if (other.state === car?.state) continue;
      const d = rayCar(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, other, length);
      if (d !== undefined) length = Math.min(length, d);
    }
    // With the gun not up yet: a little ahead of and below the eye, about where it will be.
    this.deps.tracers.add(
      this.deps.muzzleOf?.(this.deps.myId()) ?? {
        x: origin.x + dir.x * 0.8,
        y: origin.y - 0.25 + dir.y * 0.8,
        z: origin.z + dir.z * 0.8,
      },
      { x: origin.x + dir.x * length, y: origin.y + dir.y * length, z: origin.z + dir.z * length },
    );
  }

  onEvent(event: GameEvent): void {
    const { hud } = this.deps;
    const me = this.deps.myId();
    if (event.e === 'shot') {
      const at = this.deps.positionOf(event.shooter);
      const from =
        this.deps.muzzleOf?.(event.shooter) ??
        (at ? { x: at.x, y: at.y + 1.4, z: at.z } : undefined);
      const end = { x: event.endX, y: event.endY, z: event.endZ };
      this.deps.onImpact?.(end, event.hit !== 'miss', from, event.shooter);
      if (event.shooter === me) {
        if (event.hit !== 'miss') hud.showHitMarker(event.hit === 'head');
        return; // own trail was already drawn when the shot was fired
      }
      if (from) this.deps.tracers.add(from, end);
    } else if (event.e === 'punch') {
      if (event.by === me && event.target !== 0) hud.showHitMarker(false);
    } else if (event.e === 'kill') {
      hud.addKill(
        this.name(event.killer),
        this.name(event.victim),
        event.killer === me || event.victim === me,
      );
    }
  }

  private name(id: number): string {
    return id === this.deps.myId() ? this.deps.myName() : this.deps.nameOf(id);
  }
}
