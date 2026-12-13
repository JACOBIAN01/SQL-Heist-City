import {
  Button,
  SeededRng,
  applyModeHeist,
  DEFAULT_COMBAT_SETTINGS,
  DEFAULT_MOVEMENT_SETTINGS,
  DEFAULT_ATMOSPHERE_SETTINGS,
  DEFAULT_REWARD_ICONS,
  DEFAULT_VEHICLE_SETTINGS,
  colliderGridFor,
  controlsOf,
  distanceToCar,
  exitSpots,
  Flag,
  PROTOCOL_VERSION,
  SIM_DT,
  raycastMap,
  aimDirectionInto,
  aimOriginInto,
  newShotResult,
  bodyHeight,
  RISE_STEPS,
  createBody,
  knockDown,
  encodeBundle,
  encodeServerMessage,
  flagsWithWeapon,
  hasButton,
  resolveShotInto,
  stepBody,
  BODY_ABOVE_CARS,
  pushBodyOutOfCars,
  damageAt,
  spreadFor,
  type CombatSettings,
  type EntityState,
  type GameEvent,
  type GameMap,
  type HeistSettings,
  type InputCommand,
  type JsonServerMessage,
  type MatchSettings,
  type MovementSettings,
  type ServerMessage,
  type ShotTarget,
  type SelfState,
  type SnapshotMessage,
  type WeaponSpec,
  type SpawnPoint,
  type Aabb,
  type VehicleMessage,
  type VehicleReply,
  type VehicleSettings,
  type VehicleWire,
  type AtmosphereSettings,
  type ProfileMessage,
  type ProgressMessage,
  type SkillsMessage,
  type RewardIcons,
  type WorldMessage,
  type WorldSettings,
} from '@heist/shared';
import { classTaskOptions, closedTiers, type ClassMatchConfig } from '../classes/ClassMatchConfig';
import { RunOverRule } from './RunOverRule';
import { VehicleFleet, type Vehicle } from './VehicleFleet';
import { TrafficSystem } from './TrafficSystem';
import type { ChallengeGateway } from '../heist/ChallengeGateway';
import type { IssueOptions } from '../challenges/ChallengeService';
import { HeistController } from '../heist/HeistController';
import type { MatchApi } from '../heist/MatchApi';
import { InterestManager } from './InterestManager';
import { LagCompensator, type BodyPose } from './LagCompensator';
import { Player, type PlayerConnection } from './Player';
import { ShotRng } from './ShotRng';
import { AnomalyLog, type AnomalyKind } from './AnomalyLog';
import { FarthestSpawnPolicy, type SpawnPolicy } from './SpawnPolicy';

export const CLOSE_PROTOCOL = 4000;
export const CLOSE_FULL = 4001;
export const CLOSE_IDLE = 4002;
export const CLOSE_ROUND = 4003;
export const CLOSE_DUPLICATE = 4004;
export const CLOSE_SIGN_IN = 4005;
export const CLOSE_KICKED = 4006;
/** Too many messages on a challenge, practice or assessment socket. */
export const CLOSE_RATE_LIMITED = 4008;

/** The snapshot scratch objects are written in place, so they are not readonly here. */
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export type JoinResult =
  | { readonly ok: true; readonly player: Player }
  | { readonly ok: false; readonly code: number; readonly reason: string };

export interface MatchDeps {
  readonly map: GameMap;
  readonly settings: MatchSettings;
  readonly movement?: MovementSettings;
  readonly combat?: CombatSettings;
  /** Where to read combat settings again at each new round (admin edits); none keeps `combat`. */
  readonly combatSource?: () => CombatSettings;
  readonly heist?: HeistSettings;
  readonly vehicles?: VehicleSettings;
  /** The class this match is for: its question set, open banks and round length. */
  readonly classConfig?: ClassMatchConfig;
  readonly atmosphere?: AtmosphereSettings;
  readonly rewardIcons?: RewardIcons;
  /** Where to read heist, car and time-of-day settings again at each new round (admin edits); none keeps the fixed ones. */
  readonly worldSource?: () => WorldSettings;
  /** SQL tasks; without it every task request is answered "unavailable". */
  readonly challenges?: ChallengeGateway;
  /** How this match wants each task issued (the tutorial fixes the questions); none: the normal way. */
  readonly taskOptions?: (rewardKey: string) => IssueOptions | undefined;
  /** Starts every player key (`p1`, `p2`…), so matches sharing one challenge system never share a key. */
  readonly keyPrefix?: string;
  /** Seeds bullet spread so a match is reproducible in tests. */
  readonly seed?: string;
  readonly spawnPolicy?: SpawnPolicy;
  /** Wall-clock ms (idle timeouts only; the simulation runs on ticks). */
  readonly now?: () => number;
  /** Where anomalies (things an honest client never does) are written; default: a log line each. */
  readonly anomalies?: AnomalyLog;
}

interface HeldSeat {
  readonly round: number | undefined;
  readonly banked: number;
  readonly kills: number;
  readonly deaths: number;
  readonly arsenal: readonly (readonly [string, number])[];
  readonly weaponId: string;
}

const MAX_ID = 0xffff;
/** How long (s) a gun stays up, as others see it, after a shot and after the aim button is let go. */
const AIM_AFTER_SHOT_SEC = 1;
const AIM_AFTER_AIM_SEC = 0.2;
/** Height (m) a fist travels at: walls and counters above it stop a punch. */
const PUNCH_HEIGHT = 1.3;
/** Share of a car's speed passed on to somebody it hits. */
const RUN_OVER_PUSH = 0.7;
const ALL_BANK_TIERS = [1, 2, 3, 4, 5];

/**
 * One running match: who is in it and what happens each tick. It knows
 * nothing about WebSockets — connections come in as `PlayerConnection`.
 */
export class Match implements MatchApi {
  readonly players = new Map<number, Player>();
  tick = 0;
  /** Everything the server has tried to send, for `/metrics` and the load tests. */
  readonly traffic = { bytes: 0, snapshots: 0, events: 0 };
  /** Things an honest client never does (Phase 18.3). */
  readonly anomalies: AnomalyLog;
  /** Where each player stood when this tick's input began (the speed envelope). */
  private readonly before = new Map<number, { x: number; z: number }>();
  /**
   * Round progress of signed-in players who dropped out, by account (Phase 19.5): rejoining in
   * the same round gives it back (and lets them in after the join window). What they carried
   * was dropped as loot when they left, as before.
   */
  private readonly heldSeats = new Map<number, HeldSeat>();
  /** Shot ticks per player and gun in the last second (the fire-rate audit). */
  private readonly shotTicks = new Map<string, number[]>();
  private nextId = 1;
  private joinCount = 0;
  private readonly spawnPolicy: SpawnPolicy;
  private readonly now: () => number;
  private readonly movement: MovementSettings;
  private combat: CombatSettings;
  /** The heist rules (vaults, loot, tasks); public so tests and tools can drive them. */
  readonly heist: HeistController;
  /** Every car in the match; the server drives them (docs/gameplay.md "Vehicles"). */
  readonly vehicles: VehicleFleet;
  private readonly roadTraffic: TrafficSystem | undefined;
  private readonly runOver: RunOverRule;
  private vehicleSettings: VehicleSettings;
  private atmosphere: AtmosphereSettings;
  private rewardIcons: RewardIcons = DEFAULT_REWARD_ICONS;
  private readonly vehicleScratch: VehicleWire[] = [];
  private readonly vehicleRemoved: number[] = [];
  private readonly inRange = new Set<number>();
  private readonly nearBoxes: Aabb[] = [];
  /** The map as it stands (open vault doors change it); the base map is `deps.map`. */
  private collisionMap: GameMap;
  /** The map as the respawn picker sees it: hospital spots in place of street spawns, when there are any. */
  private readonly respawnMap: GameMap;
  private readonly lagComp: LagCompensator;
  private readonly interest: InterestManager;
  // Scratch space reused by every snapshot: nothing here is allocated per tick.
  private readonly scratchIds: number[] = [];
  private readonly scratchRemoved: number[] = [];
  private readonly entityPool: Mutable<EntityState>[] = [];
  private readonly snapshotCounts = { entities: 0, removed: 0, vehicles: 0, vehiclesRemoved: 0 };
  private readonly snapshotMessage: Mutable<SnapshotMessage>;
  private readonly positionOf = (id: number) => this.players.get(id)?.body;
  // Shot scratch: a tick can fire dozens of bullets and none of this is allocated per shot.
  private readonly shotRng = new ShotRng();
  private readonly seedNumber: number;
  private readonly aimFrom = { x: 0, y: 0, z: 0 };
  private readonly aimDir = { x: 0, y: 0, z: 0 };
  private readonly shotResult = newShotResult();
  private readonly shotTargets: Mutable<ShotTarget>[] = [];
  private readonly nearShooter: number[] = [];
  private readonly rewound: BodyPose = { x: 0, y: 0, z: 0, height: 0 };
  private shotEvent: Extract<GameEvent, { e: 'shot' }> | undefined;
  private shotBytes: Uint8Array = new Uint8Array(0);
  private shotStamp = 0;
  private readonly bundleParts: Uint8Array[] = [];
  private shotTargetCount = 0;
  private shotRange = 0;

  constructor(private readonly deps: MatchDeps) {
    this.anomalies = deps.anomalies ?? new AnomalyLog();
    this.collisionMap = deps.map;
    this.respawnMap = deps.map.respawns ? { ...deps.map, spawns: deps.map.respawns } : deps.map;
    this.movement = deps.movement ?? DEFAULT_MOVEMENT_SETTINGS;
    this.combat = deps.combat ?? DEFAULT_COMBAT_SETTINGS;
    this.interest = new InterestManager(deps.settings.interest);
    this.seedNumber = hashString(deps.seed ?? 'match');
    this.snapshotMessage = {
      t: 'snapshot',
      tick: 0,
      ackSeq: 0,
      self: {
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        flags: 0,
        hp: 0,
        weapon: 0,
        ammo: 0,
        vehicle: 0,
        down: 0,
      },
      entities: this.entityPool,
      removed: this.scratchRemoved,
      vehicles: this.vehicleScratch,
      vehiclesRemoved: this.vehicleRemoved,
    };
    // A bit more history than the rewind cap, so the oldest legal rewind is always covered.
    this.lagComp = new LagCompensator(
      Math.ceil((this.combat.maxLagCompMs / 1000) * deps.settings.tickRate) + 4,
    );
    this.spawnPolicy = deps.spawnPolicy ?? new FarthestSpawnPolicy();
    this.now = deps.now ?? Date.now;
    if (deps.classConfig) {
      this.classConfig = deps.classConfig;
      this.classTasks = classTaskOptions(deps.classConfig);
    }
    const vehicleSettings = deps.vehicles ?? DEFAULT_VEHICLE_SETTINGS;
    this.vehicleSettings = vehicleSettings;
    this.atmosphere = deps.atmosphere ?? DEFAULT_ATMOSPHERE_SETTINGS;
    this.rewardIcons = deps.rewardIcons ?? DEFAULT_REWARD_ICONS;
    this.vehicles = new VehicleFleet(deps.map, vehicleSettings);
    // Cars that drive themselves along the streets (Phase 29.2), on maps that are cities.
    this.roadTraffic =
      deps.map.city && vehicleSettings.traffic.count > 0
        ? new TrafficSystem(
            this.vehicles,
            deps.map.city,
            () => this.vehicleSettings.traffic,
            new SeededRng(`traffic:${deps.seed ?? 'match'}`),
          )
        : undefined;
    this.runOver = new RunOverRule(
      vehicleSettings.runOver,
      deps.settings.tickRate,
      this.movement.radius,
      BODY_ABOVE_CARS,
    );
    this.heist = new HeistController(
      this,
      deps.heist && this.withClassOverrides(deps.heist),
      deps.challenges,
      undefined,
      deps.taskOptions ?? (deps.classConfig ? (key) => this.classTasks?.(key) : undefined),
      closedTiers(deps.classConfig?.banksOpen ?? ALL_BANK_TIERS),
    );
  }

  get map(): GameMap {
    return this.deps.map;
  }

  get settings(): MatchSettings {
    return this.deps.settings;
  }

  get tickRate(): number {
    return this.deps.settings.tickRate;
  }

  get maxHp(): number {
    return this.combat.maxHp;
  }

  weaponSpec(id: string): WeaponSpec | undefined {
    return this.combat.weapons[id];
  }

  /** Every gun's numbers, as clients need them to predict fire and draw what they see. */
  get weapons(): CombatSettings['weapons'] {
    return this.combat.weapons;
  }

  /**
   * Picks up combat settings the admin changed, between rounds, and tells
   * every client. The lag-compensation window stays as the match started
   * (it sized the position history).
   */
  refreshWorld(): void {
    const next = this.deps.worldSource?.();
    if (!next) return;
    this.heist.refreshSettings(this.withClassOverrides(next.heist));
    this.vehicleSettings = next.vehicles;
    this.atmosphere = next.atmosphere;
    this.rewardIcons = next.rewardIcons;
    this.vehicles.apply(next.vehicles);
    this.runOver.configure(next.vehicles.runOver);
    this.broadcastJson(this.worldMessage());
  }

  /** The car and sky numbers, to one player (on join). */
  sendWorld(player: Player): void {
    this.sendJson(player, this.worldMessage());
  }

  /** The class this match serves; replaced when the teacher edits it (see applyClassConfig). */
  private classConfig: ClassMatchConfig | undefined;
  private classTasks: ((rewardKey: string) => IssueOptions) | undefined;

  /**
   * The teacher edited the class: new question set, banks and round length. Questions and
   * closed vaults take effect at once (the lock rule asks each time); round length and
   * closed banks' loose cash at the next round.
   */
  applyClassConfig(config: ClassMatchConfig): void {
    this.classConfig = config;
    this.classTasks = classTaskOptions(config);
    this.heist.setClosedTiers(closedTiers(config.banksOpen));
    this.heist.squads.configure(config);
    for (const p of this.players.values()) this.heist.squads.send(p);
    this.broadcastJson({ t: 'vaults', vaults: this.heist.vaults.views() });
  }

  get classInfo(): ClassMatchConfig | undefined {
    return this.classConfig;
  }

  /** A class's round length wins over the admin's heist setting. */
  private withClassOverrides(heist: HeistSettings): HeistSettings {
    const config = this.classConfig;
    if (!config) return heist;
    // The mode's changes go on first; the teacher's own round length still wins over them.
    const withMode = applyModeHeist(heist, config.mode);
    return config.roundMinutes ? { ...withMode, roundMinutes: config.roundMinutes } : withMode;
  }

  private worldMessage(): WorldMessage {
    return {
      t: 'world',
      vehicles: this.vehicleSettings,
      atmosphere: this.atmosphere,
      rewardIcons: this.rewardIcons,
    };
  }

  refreshCombat(): void {
    const next = this.deps.combatSource?.();
    if (!next) return;
    this.combat = { ...next, maxLagCompMs: this.combat.maxLagCompMs };
    this.broadcastJson({ t: 'weapons', weapons: this.combat.weapons });
  }

  get unarmedStart(): boolean {
    return this.deps.map.unarmedStart === true;
  }

  getPlayer(id: number): Player | undefined {
    return this.players.get(id);
  }

  playerList(): Iterable<Player> {
    return this.players.values();
  }

  playersNear(x: number, z: number, radius: number): Player[] {
    const ids: number[] = [];
    const found = this.interest.grid.collectNear(x, z, radius, ids);
    const out: Player[] = [];
    for (let i = 0; i < found; i++) {
      const p = this.players.get(ids[i] as number);
      if (p && Math.hypot(p.body.x - x, p.body.z - z) <= radius) out.push(p);
    }
    return out;
  }

  sendJson(player: Player, message: JsonServerMessage): void {
    if (player.isDummy) return;
    this.sendTo(player, { t: 'json', text: JSON.stringify(message) });
  }

  setCollisionMap(map: GameMap): void {
    this.collisionMap = map;
  }

  broadcastJson(message: JsonServerMessage): void {
    const text = JSON.stringify(message);
    for (const p of this.players.values()) if (!p.isDummy) this.sendTo(p, { t: 'json', text });
  }

  /** A held seat for this account, if it is from the round being played now. */
  private heldSeatFor(accountId: number): HeldSeat | undefined {
    const seat = this.heldSeats.get(accountId);
    return seat && seat.round === this.roundNumber && !this.heist.roundOver ? seat : undefined;
  }

  resetPlayersForRound(): void {
    this.heldSeats.clear();
    // Everyone on foot again and every car back in its spot.
    for (const p of this.players.values()) p.vehicleId = 0;
    this.vehicles.reset();
    for (const p of this.players.values()) {
      p.kills = 0;
      p.deaths = 0;
      p.banked = 0;
      p.cash = 0;
      p.speedScale = 1;
      p.rank = 0;
      p.rankedOf = 0;
      p.hp = this.combat.maxHp;
      p.alive = true;
      p.cooldown = 0;
      const spawn =
        p.home ??
        this.spawnPolicy.pick(
          this.deps.map,
          [...this.players.values()].filter((o) => o !== p && o.alive).map((o) => o.body),
        );
      this.lagComp.forget(p.id);
      Object.assign(p.body, createBody(spawn.x, p.homeY, spawn.z));
      p.yaw = spawn.yaw;
      this.equipStartingGear(p, p.isDummy);
      p.protectedUntilTick = p.isDummy
        ? 0
        : this.tick + this.ticksFor(this.combat.spawnProtectionSec);
    }
  }

  teleport(player: Player, x: number, y: number, z: number): void {
    Object.assign(player.body, createBody(x, y, z));
    this.interest.update(player.id, x, z);
  }

  /** A JSON frame from a client (SQL tasks, interactions); ignored if the player is gone. */
  receiveJson(id: number, text: string): void {
    const player = this.players.get(id);
    if (!player) return;
    player.lastHeardAt = this.now();
    this.heist.onJson(player, text);
  }

  join(
    protocol: number,
    rawName: string,
    connection: PlayerConnection,
    accountId?: number,
  ): JoinResult {
    if (protocol !== PROTOCOL_VERSION) {
      return { ok: false, code: CLOSE_PROTOCOL, reason: 'Client is out of date, reload the page' };
    }
    const cap = Math.min(this.deps.settings.maxPlayers, this.classConfig?.playerCap ?? Infinity);
    // Guards and police are not players: they take no seat.
    if (this.humanCount >= cap) {
      return { ok: false, code: CLOSE_FULL, reason: 'Match is full' };
    }
    const held = accountId === undefined ? undefined : this.heldSeatFor(accountId);
    if (!this.heist.canJoin() && !held) {
      return {
        ok: false,
        code: CLOSE_ROUND,
        reason: 'This round is under way. Join the next one.',
      };
    }
    // The same account again: a reconnect whose old socket is not yet known to be dead, or a
    // second tab. The newest connection wins; the old one is told why and its seat is held.
    const earlier =
      accountId === undefined
        ? undefined
        : [...this.players.values()].find((p) => p.accountId === accountId);
    if (earlier) {
      earlier.connection.close(CLOSE_DUPLICATE, 'Signed in somewhere else');
      this.leave(earlier.id);
    }
    const id = this.allocateId();
    const key = `${this.deps.keyPrefix ?? ''}p${++this.joinCount}`;
    const spawn = this.spawnPolicy.pick(
      this.deps.map,
      [...this.players.values()].map((p) => p.body),
    );
    const player = new Player(
      id,
      cleanName(rawName, id),
      connection,
      spawn,
      this.now(),
      this.combat.maxHp,
    );
    player.key = key;
    if (accountId !== undefined) player.accountId = accountId;
    this.equipStartingGear(player);
    const seat = accountId === undefined ? undefined : this.heldSeatFor(accountId);
    if (seat && accountId !== undefined) {
      this.heldSeats.delete(accountId);
      player.banked = seat.banked;
      player.kills = seat.kills;
      player.deaths = seat.deaths;
      player.arsenal.clear();
      for (const [gun, rounds] of seat.arsenal) player.arsenal.set(gun, rounds);
      if (seat.weaponId && player.arsenal.has(seat.weaponId)) player.equip(seat.weaponId);
    }
    player.protectedUntilTick = this.tick + this.ticksFor(this.combat.spawnProtectionSec);
    this.players.set(id, player);

    this.sendTo(player, {
      t: 'welcome',
      playerId: id,
      tick: this.tick,
      tickRate: this.deps.settings.tickRate,
      mapId: this.deps.map.id,
    });
    // Tell the newcomer who is already here, and everyone else about the newcomer.
    for (const other of this.players.values()) {
      if (other.id === id) continue;
      this.sendTo(player, { t: 'event', event: { e: 'joined', id: other.id, name: other.name } });
    }
    this.broadcast({ e: 'joined', id, name: player.name }, id);
    this.heist.onJoin(player);
    for (const l of this.joinListeners) l(player);
    return { ok: true, player };
  }

  /**
   * What a player holds at the start of a life: nothing on heist maps (guns
   * are earned with SQL), the sandbox rifle with endless ammo elsewhere.
   */
  private equipStartingGear(player: Player, alwaysArmed = false): void {
    player.disarm();
    player.armour = 0;
    if (player.isGuard && player.guardWeapon) {
      player.infiniteAmmo = true;
      player.giveWeapon(player.guardWeapon, this.combat.weapons[player.guardWeapon]?.magSize ?? 0);
      return;
    }
    if (this.deps.map.unarmedStart && !alwaysArmed) {
      // A holstered pistol with one magazine: enough to defend yourself, not to win a fight.
      const starter = this.combat.weapons[this.combat.starterWeapon];
      player.infiniteAmmo = false;
      if (starter && !this.deps.map.noStarterGun && !this.heist.duels.enabled)
        player.arsenal.set(this.combat.starterWeapon, starter.magSize);
      return;
    }
    const id = this.combat.sandboxWeapon;
    player.infiniteAmmo = true;
    player.giveWeapon(id, this.combat.weapons[id]?.magSize ?? 0);
  }

  /** Adds a stationary target (sandbox only). It has no connection and is never idle-dropped. */
  addDummy(name: string, spot: SpawnPoint): Player {
    const quiet: PlayerConnection = { send: () => {}, close: () => {} };
    const player = new Player(this.allocateId(), name, quiet, spot, this.now(), this.combat.maxHp);
    this.equipStartingGear(player, true);
    player.isDummy = true;
    player.home = spot;
    this.players.set(player.id, player);
    this.broadcast({ e: 'joined', id: player.id, name }, player.id);
    return player;
  }

  /** People in the match: everyone but bank guards and police, who take no seat. */
  get humanCount(): number {
    let n = 0;
    for (const p of this.players.values()) if (!p.isGuard) n++;
    return n;
  }

  /** Adds a bank guard (Phase 29.3): a target with a gun, driven by the guard system, never idle-dropped. */
  addGuard(name: string, spot: SpawnPoint, floor: number, weapon: string): Player {
    const guard = this.addDummy(name, spot);
    guard.isGuard = true;
    guard.guardWeapon = weapon;
    guard.homeY = floor;
    this.teleport(guard, spot.x, floor, spot.z);
    this.equipStartingGear(guard, true);
    return guard;
  }

  removeNpc(player: Player): void {
    this.leave(player.id);
  }

  /** Puts commands in a computer-driven player's queue, as a client would send them. */
  drive(player: Player, commands: readonly InputCommand[]): void {
    player.enqueue(commands, this.deps.settings.maxCommandsPerTick * 4);
  }

  leave(id: number): void {
    const leaving = this.players.get(id);
    if (!leaving || !this.players.delete(id)) return;
    if (leaving.accountId !== undefined && !this.heist.roundOver)
      this.heldSeats.set(leaving.accountId, {
        round: this.roundNumber,
        banked: leaving.banked,
        kills: leaving.kills,
        deaths: leaving.deaths,
        arsenal: [...leaving.arsenal],
        weaponId: leaving.weaponId,
      });
    this.before.delete(id);
    for (const key of this.shotTicks.keys())
      if (key.startsWith(`${id}:`)) this.shotTicks.delete(key);
    this.releaseVehicle(leaving);
    this.heist.onLeave(leaving);
    for (const l of this.leaveListeners) l(leaving);
    this.lagComp.forget(id);
    this.interest.remove(id);
    this.broadcast({ e: 'left', id });
  }

  private readonly joinListeners: ((player: Player) => void)[] = [];
  private readonly leaveListeners: ((player: Player) => void)[] = [];

  /** Hears about every player who joins (their profile is sent). */
  onPlayerJoined(listener: (player: Player) => void): void {
    this.joinListeners.push(listener);
  }

  onPlayerLeft(listener: (player: Player) => void): void {
    this.leaveListeners.push(listener);
  }

  /** Sends a signed-in player's own profile (and nobody else's). */
  sendProfile(accountId: number, message: ProfileMessage): void {
    for (const p of this.players.values()) if (p.accountId === accountId) this.sendJson(p, message);
  }

  /** Everyone in the match. */
  allPlayers(): Player[] {
    return [...this.players.values()];
  }

  /** The connections of one signed-in account (normally one). */
  playersOfAccount(accountId: number): Player[] {
    return [...this.players.values()].filter((p) => p.accountId === accountId);
  }

  /** Sends a signed-in player's skill tree (and nobody else's). */
  sendSkills(accountId: number, message: SkillsMessage): void {
    for (const p of this.players.values()) if (p.accountId === accountId) this.sendJson(p, message);
  }

  /** Sends a signed-in player's rank and XP (and nobody else's). */
  sendProgress(accountId: number, message: ProgressMessage): void {
    for (const p of this.players.values()) if (p.accountId === accountId) this.sendJson(p, message);
  }

  /** The round the match is in (1 for the first), or undefined without rounds. */
  get roundNumber(): number | undefined {
    return this.heist.round?.number;
  }

  /** The teacher removes a player: their connection closes and they leave the match. */
  kick(id: number, reason = 'Removed by your teacher'): boolean {
    const player = this.players.get(id);
    if (!player) return false;
    player.connection.close(CLOSE_KICKED, reason);
    this.leave(id);
    return true;
  }

  /** The teacher renamed a player: it takes effect now, and everyone is told. */
  renameByAccount(accountId: number, name: string): void {
    for (const p of this.players.values()) {
      if (p.accountId !== accountId) continue;
      p.name = cleanName(name, p.id);
      this.broadcast({ e: 'joined', id: p.id, name: p.name });
    }
  }

  /** Player id of a signed-in account in this match, if present. */
  playerIdOfAccount(accountId: number): number | undefined {
    for (const p of this.players.values()) if (p.accountId === accountId) return p.id;
    return undefined;
  }

  /** Called with decoded input; applied on the next tick. */
  receiveInput(id: number, commands: readonly InputCommand[]): void {
    const player = this.players.get(id);
    if (!player) return;
    player.lastHeardAt = this.now();
    const dropped = player.enqueue(commands, this.deps.settings.inputQueueLimit);
    if (dropped > 0) this.reportAnomaly(player, 'input_flood', { dropped });
    const claimed = commands.reduce((m, c) => Math.max(m, c.viewLagMs), 0);
    if (claimed > this.combat.maxLagCompMs + 50)
      this.reportAnomaly(player, 'lag_claim', { ms: claimed, max: this.combat.maxLagCompMs });
  }

  /** Notes something an honest client never does (the action itself was already refused or corrected). */
  reportAnomaly(player: Player, kind: AnomalyKind, detail?: Record<string, unknown>): void {
    this.anomalies.record({
      at: this.now(),
      tick: this.tick,
      player: player.key,
      ...(player.accountId === undefined ? {} : { accountId: player.accountId }),
      kind,
      ...(detail ? { detail } : {}),
    });
  }

  /** Marks the client as alive without carrying game data (ping, keep-alives). */
  touch(id: number): void {
    const player = this.players.get(id);
    if (player) player.lastHeardAt = this.now();
  }

  /** One authoritative step: simulate, then send each player their view. */
  step(): void {
    this.tick++;
    this.dropIdlePlayers();
    this.respawnDue();
    // Positions can change outside movement (respawns, joins): refresh the grid before shots use it.
    for (const p of this.players.values()) this.interest.update(p.id, p.body.x, p.body.z);
    this.notePositions();
    for (const player of this.players.values()) this.applyInput(player);
    this.checkSpeeds();
    this.roadTraffic?.tick(
      this.collisionMap,
      this.players.values(),
      this.tick / this.deps.settings.tickRate,
    );
    this.vehicles.coast(this.collisionMap, 1 / this.deps.settings.tickRate);
    this.vehicles.settle();
    // Drivers sit exactly where their (settled) car is.
    for (const player of this.players.values()) {
      const car = player.vehicleId ? this.vehicles.get(player.vehicleId) : undefined;
      if (car) this.ride(player, car);
    }
    this.runOverPass();
    this.recordHistory();
    this.heist.onTick();
    this.sendSnapshots();
  }

  private notePositions(): void {
    for (const p of this.players.values()) {
      const at = this.before.get(p.id);
      if (at) {
        at.x = p.body.x;
        at.z = p.body.z;
      } else this.before.set(p.id, { x: p.body.x, z: p.body.z });
    }
  }

  /**
   * The speed envelope: on foot, nobody moves further in one tick than the most commands a tick
   * applies at sprint speed allow (plus room for being pushed out of a car). Movement is
   * simulated here, so this should never trip; if it does, a physics bug is being used.
   */
  private checkSpeeds(): void {
    const limit =
      this.deps.settings.maxCommandsPerTick * SIM_DT * this.movement.sprintSpeed * 1.25 + 1;
    for (const p of this.players.values()) {
      const at = this.before.get(p.id);
      if (!at || !p.alive || p.vehicleId !== 0) continue;
      const moved = Math.hypot(p.body.x - at.x, p.body.z - at.z);
      if (moved > limit)
        this.reportAnomaly(p, 'speed', { metres: Math.round(moved * 100) / 100, limit });
    }
  }

  /** Cars with a driver hurt people on foot they touch; the kill is the driver's (12.3). */
  private runOverPass(): void {
    for (const car of this.vehicles.all()) {
      const driver = car.driver ? this.players.get(car.driver) : undefined;
      if (!driver || car.state.speed === 0) continue;
      for (const person of this.players.values()) {
        if (person === driver || !person.alive || person.vehicleId !== 0) continue;
        const damage = this.runOver.hit(this.tick, car, {
          id: person.id,
          x: person.body.x,
          z: person.body.z,
          y: person.body.y,
        });
        if (damage <= 0) continue;
        this.damage(person, damage, driver);
        // Thrown the way the car was going, and up over the bonnet.
        const { yaw, speed } = car.state;
        const push = speed * RUN_OVER_PUSH;
        this.knock(person, -Math.sin(yaw) * push, 4, -Math.cos(yaw) * push);
      }
    }
  }

  /**
   * Applies at most `maxCommandsPerTick` queued commands, in order, with the
   * same movement step the client predicts with. The cap is the speed-hack
   * guard: a client cannot move further by sending more commands than time allows.
   */
  private applyInput(player: Player): void {
    if (!player.alive) {
      // Nothing is simulated while dead, but acknowledge what arrived so the client stops replaying it.
      const newest = player.queue.at(-1);
      if (newest) player.lastAppliedSeq = newest.seq;
      player.queue.length = 0;
      return;
    }
    const budget = Math.min(this.deps.settings.maxCommandsPerTick, player.queue.length);
    const car = player.vehicleId ? this.vehicles.get(player.vehicleId) : undefined;
    for (let i = 0; i < budget; i++) {
      const command = player.queue.shift();
      if (!command) break;
      if (car) {
        // At the wheel: the stick drives the car, the body rides along, nobody shoots.
        this.vehicles.drive(car, controlsOf(command), this.collisionMap);
        this.ride(player, car);
        player.yaw = command.yaw;
        player.pitch = command.pitch;
        player.lastAppliedSeq = command.seq;
        continue;
      }
      stepBody(player.body, command, SIM_DT, this.collisionMap, this.movement, player.speedScale);
      pushBodyOutOfCars(player.body, this.movement, this.vehicles.all(), this.collisionMap);
      player.yaw = command.yaw;
      player.pitch = command.pitch;
      player.lastAppliedSeq = command.seq;
      player.cooldown = Math.max(0, player.cooldown - SIM_DT);
      if (player.weaponWire !== 0) {
        if (hasButton(command.buttons, Button.Fire)) this.raiseGun(player, AIM_AFTER_SHOT_SEC);
        else if (hasButton(command.buttons, Button.Aim)) this.raiseGun(player, AIM_AFTER_AIM_SEC);
      }
      // Tolerance: eight 1/60 s steps must exactly cover a 450 rpm cooldown despite float error.
      if (
        hasButton(command.buttons, Button.Fire) &&
        player.cooldown <= 1e-9 &&
        player.body.down === 0
      ) {
        if (player.weaponId) this.fire(player, command);
        else this.punch(player, command);
      }
    }
  }

  /** The gun is up for at least this long: everyone sees the player square to their aim. */
  private raiseGun(player: Player, seconds: number): void {
    player.aimingUntilTick = Math.max(player.aimingUntilTick, this.tick + this.ticksFor(seconds));
  }

  /**
   * Hitscan: each pellet is a ray from the shooter's aim origin. The server
   * decides everything (what is hit, damage, kills); the client only sends
   * where it was aiming.
   */
  private fire(shooter: Player, command: InputCommand): void {
    const weapon = this.combat.weapons[shooter.weaponId];
    if (!weapon) return;
    if (!shooter.infiniteAmmo) {
      const rounds = shooter.ammo;
      if (rounds <= 0) return; // click: empty
      shooter.arsenal.set(shooter.weaponId, rounds - 1);
    }
    shooter.cooldown += 60 / weapon.rpm;
    this.auditFireRate(shooter, weapon.rpm);
    // A player cannot shoot from behind spawn protection.
    shooter.protectedUntilTick = 0;

    const origin = aimOriginInto(this.aimFrom, shooter.body, command.yaw, this.movement);
    const targets = this.targetsFor(shooter, command, weapon.range);
    // Running spoils a rifle's aim more than an SMG's; aiming down the sights tightens every gun.
    const spread = spreadFor(
      weapon,
      Math.hypot(shooter.body.vx, shooter.body.vz),
      this.movement.sprintSpeed,
      hasButton(command.buttons, Button.Aim),
    );
    const rng = this.shotRng;
    rng.reseed(this.seedNumber, this.tick, shooter.id, command.seq);

    for (let pellet = 0; pellet < weapon.pellets; pellet++) {
      // Random point in a cone: uniform over the disc, so spread is not biased to the centre.
      const radius = spread * Math.sqrt(rng.next());
      const angle = rng.next() * Math.PI * 2;
      const dir = aimDirectionInto(
        this.aimDir,
        command.yaw + (radius * Math.cos(angle)) / Math.max(0.2, Math.cos(command.pitch)),
        command.pitch + radius * Math.sin(angle),
      );
      const result = resolveShotInto(
        this.shotResult,
        this.collisionMap,
        origin,
        dir,
        weapon.range,
        targets,
        this.combat,
        this.shotTargetCount,
      );
      this.broadcastShot({
        e: 'shot',
        shooter: shooter.id,
        endX: result.end.x,
        endY: result.end.y,
        endZ: result.end.z,
        hit: result.hit,
        target: result.target,
      });
      if (result.hit === 'miss') continue;
      const victim = this.players.get(result.target);
      if (!victim) continue;
      // Line of sight, checked again on its own: a hit never counts through a wall.
      const wall = raycastMap(
        this.collisionMap,
        origin.x,
        origin.y,
        origin.z,
        dir.x,
        dir.y,
        dir.z,
        result.distance,
      );
      if (wall !== undefined && wall < result.distance - 1e-3) {
        this.reportAnomaly(shooter, 'hit_through_wall', { victim: victim.key });
        continue;
      }
      const damage =
        damageAt(weapon, result.distance) *
        (result.hit === 'head' ? this.combat.headshotMultiplier : 1);
      this.damage(victim, damage, shooter);
    }
  }

  /** Somebody goes flying. Practice targets are never simulated, so they would not get up. */
  private knock(victim: Player, vx: number, vy: number, vz: number): void {
    if (!victim.alive || victim.vehicleId !== 0 || this.isProtected(victim)) return;
    if (victim.isDummy && !victim.isGuard) return;
    knockDown(victim.body, vx, vy, vz, this.movement);
  }

  /**
   * Fists: the nearest person within reach and roughly in front, where the puncher saw them, with
   * no wall between. Thrown at a run it knocks them down.
   */
  private punch(player: Player, command: InputCommand): void {
    if (this.heist.duels.enabled) return;
    const { melee } = this.combat;
    player.cooldown += melee.cooldownSec;
    this.raiseGun(player, melee.cooldownSec);
    const from = player.body;
    const dirX = -Math.sin(command.yaw);
    const dirZ = -Math.cos(command.yaw);
    const targets = this.targetsFor(player, command, melee.reach);
    const minCos = Math.cos((melee.arcDegrees * Math.PI) / 360);
    let best: ShotTarget | undefined;
    let bestAt = Infinity;
    for (let i = 0; i < this.shotTargetCount; i++) {
      const t = targets[i] as ShotTarget;
      const dx = t.x - from.x;
      const dz = t.z - from.z;
      const d = Math.hypot(dx, dz);
      if (d > melee.reach || d >= bestAt || Math.abs(t.y - from.y) > 1.2) continue;
      if (d > 0.01 && (dx * dirX + dz * dirZ) / d < minCos) continue;
      const chest = from.y + PUNCH_HEIGHT;
      if (
        d > 0.01 &&
        raycastMap(this.collisionMap, from.x, chest, from.z, dx / d, 0, dz / d, d) !== undefined
      )
        continue;
      best = t;
      bestAt = d;
    }
    const victim = best ? this.players.get(best.id) : undefined;
    this.broadcastQueued({ e: 'punch', by: player.id, target: victim?.id ?? 0 });
    if (!victim) return;
    // Landing one is an attack; swinging at the air (the click that starts the game) is not.
    player.protectedUntilTick = 0;
    this.damage(victim, melee.damage, player);
    if (Math.hypot(from.vx, from.vz) >= melee.knockFromSpeed)
      this.knock(victim, dirX * melee.knockSpeed, 2, dirZ * melee.knockSpeed);
  }

  /**
   * Who a shot can hit, and where they were *as the shooter saw them*: rewound
   * by the lag the client reports, capped so a lying client can reach back at
   * most `maxLagCompMs`. Only completed ticks are used, so every target is
   * judged at the same moment regardless of processing order within a tick.
   */
  private targetsFor(shooter: Player, command: InputCommand, range: number): ShotTarget[] {
    const lagMs = Math.min(command.viewLagMs, this.combat.maxLagCompMs);
    const rewindTick = this.tick - (lagMs / 1000) * this.deps.settings.tickRate;
    const targets = this.shotTargets;
    // Only players near the shooter can be in range; the margin covers how far they
    // can have moved since the grid was last updated (max rewind × top speed, with room).
    const nearby = this.nearShooter;
    const found = this.interest.grid.collectNear(shooter.body.x, shooter.body.z, range + 6, nearby);
    let n = 0;
    for (let i = 0; i < found; i++) {
      const p = this.players.get(nearby[i] as number);
      if (!p || p === shooter || !p.alive || this.isProtected(p)) continue;
      let slot = targets[n];
      if (!slot) {
        slot = { id: 0, x: 0, y: 0, z: 0, height: 0 };
        targets[n] = slot;
      }
      n++;
      slot.id = p.id;
      if (this.lagComp.poseAt(p.id, rewindTick, this.rewound)) {
        slot.x = this.rewound.x;
        slot.y = this.rewound.y;
        slot.z = this.rewound.z;
        slot.height = this.rewound.height;
      } else {
        slot.x = p.body.x;
        slot.y = p.body.y;
        slot.z = p.body.z;
        slot.height = bodyHeight(p.body, this.movement);
      }
    }
    this.shotTargetCount = n;
    return targets;
  }

  /**
   * The fire-rate audit: shots from one gun in the last second never exceed its rate (the
   * cooldown already spaces them; this catches anything that would get around it).
   */
  private auditFireRate(shooter: Player, rpm: number): void {
    const key = `${shooter.id}:${shooter.weaponId}`;
    const window = this.deps.settings.tickRate;
    const ticks = (this.shotTicks.get(key) ?? []).filter((t) => t > this.tick - window);
    ticks.push(this.tick);
    this.shotTicks.set(key, ticks);
    const allowed = Math.ceil(rpm / 60) + 1;
    if (ticks.length > allowed)
      this.reportAnomaly(shooter, 'fire_rate', {
        shots: ticks.length,
        allowed,
        weapon: shooter.weaponId,
      });
  }

  private recordHistory(): void {
    for (const p of this.players.values()) {
      this.interest.update(p.id, p.body.x, p.body.z);
      if (!p.alive) continue;
      this.lagComp.record(
        this.tick,
        p.id,
        p.body.x,
        p.body.y,
        p.body.z,
        bodyHeight(p.body, this.movement),
      );
    }
  }

  /** Applies damage and handles a kill; public for tests and for rules that hurt players (none yet). */
  damage(victim: Player, amount: number, attacker: Player): void {
    if (!victim.alive || this.isProtected(victim) || this.heist.roundOver) return;
    const armour = victim.isGuard ? this.heist.settings.guards.damageTakenScale : 1;
    const dealt = Math.round(amount * armour * this.heist.squads.damageScale(victim));
    // Body armour soaks damage first.
    const soaked = Math.min(victim.armour, dealt);
    victim.armour -= soaked;
    victim.hp = Math.max(0, victim.hp - (dealt - soaked));
    this.heist.onDamaged(victim);
    if (victim.hp > 0) return;
    victim.alive = false;
    this.releaseVehicle(victim);
    victim.deaths++;
    attacker.kills++;
    victim.respawnAtTick = this.tick + this.ticksFor(this.combat.respawnDelaySec);
    this.heist.onDeath(victim, attacker);
    this.broadcastQueued({ e: 'kill', killer: attacker.id, victim: victim.id });
  }

  private respawnDue(): void {
    for (const p of this.players.values()) {
      if (p.alive || this.tick < p.respawnAtTick) continue;
      const spawn =
        p.home ??
        this.spawnPolicy.pick(
          this.respawnMap,
          [...this.players.values()].filter((o) => o !== p && o.alive).map((o) => o.body),
        );
      this.lagComp.forget(p.id);
      Object.assign(p.body, createBody(spawn.x, p.homeY, spawn.z));
      p.yaw = spawn.yaw;
      p.hp = this.combat.respawnHp;
      p.alive = true;
      p.cooldown = 0;
      this.equipStartingGear(p, p.isDummy);
      this.heist.onRespawn(p);
      // Dummies are targets: protection would only get in the way of testing.
      p.protectedUntilTick = p.isDummy
        ? 0
        : this.tick + this.ticksFor(this.combat.spawnProtectionSec);
    }
  }

  private isProtected(player: Player): boolean {
    return this.tick < player.protectedUntilTick;
  }

  private ticksFor(seconds: number): number {
    return Math.round(seconds * this.deps.settings.tickRate);
  }

  private dropIdlePlayers(): void {
    const cutoff = this.now() - this.deps.settings.idleTimeoutMs;
    for (const player of [...this.players.values()]) {
      if (!player.isDummy && player.lastHeardAt < cutoff) {
        player.connection.close(CLOSE_IDLE, 'Timed out');
        this.leave(player.id);
      }
    }
  }

  /**
   * Each client gets itself in full every tick, plus only the other players
   * its interest policy says are due (near often, far rarely, out of range never).
   * Scratch arrays and entity objects are reused across clients and ticks.
   */
  private sendSnapshots(): void {
    const ids = this.scratchIds;
    const removed = this.scratchRemoved;
    const pool = this.entityPool;
    const snapshot = this.snapshotMessage;
    const counts = this.snapshotCounts;
    const self = snapshot.self as { -readonly [K in keyof SelfState]: SelfState[K] };
    for (const player of this.players.values()) {
      if (player.isDummy) continue; // nobody is listening
      const b = player.body;
      this.interest.select(
        { id: player.id, x: b.x, z: b.z, lastSent: player.lastSent },
        this.tick,
        this.positionOf,
        ids,
        removed,
      );
      const selected = this.interest.selected;
      let listed = 0;
      for (let i = 0; i < selected; i++) {
        const other = this.players.get(ids[i] as number);
        if (!other) continue;
        let slot = pool[listed];
        if (!slot) {
          slot = { id: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, flags: 0, hp: 0 };
          pool[listed] = slot;
        }
        listed++;
        slot.id = other.id;
        slot.x = other.body.x;
        slot.y = other.body.y;
        slot.z = other.body.z;
        slot.yaw = other.yaw;
        slot.pitch = other.pitch;
        slot.flags = flagsOf(other, this.isProtected(other), this.tick < other.aimingUntilTick);
        slot.hp = other.hp;
      }
      counts.entities = listed;
      counts.removed = this.interest.removedCount;
      self.x = b.x;
      self.y = b.y;
      self.z = b.z;
      self.vx = b.vx;
      self.vy = b.vy;
      self.vz = b.vz;
      self.flags = flagsOf(player, this.isProtected(player), this.tick < player.aimingUntilTick);
      self.hp = player.hp;
      self.weapon = player.weaponWire;
      self.vehicle = player.vehicleId;
      self.down = b.down;
      this.selectVehicles(player, counts);
      self.ammo = player.infiniteAmmo
        ? (this.combat.weapons[player.weaponId]?.magSize ?? 0)
        : player.ammo;
      snapshot.tick = this.tick;
      snapshot.ackSeq = player.lastAppliedSeq;
      this.sendTo(player, snapshot, counts);
    }
  }

  /** Cars within this client's far range (and their own, always), plus the ones that left it. */
  private selectVehicles(
    player: Player,
    counts: { vehicles?: number; vehiclesRemoved?: number },
  ): void {
    const range = this.deps.settings.interest.farRange;
    const out = this.vehicleScratch;
    const inRange = this.inRange;
    inRange.clear();
    let n = 0;
    for (const car of this.vehicles.all()) {
      const near =
        car.id === player.vehicleId ||
        Math.hypot(car.state.x - player.body.x, car.state.z - player.body.z) <= range;
      if (!near) continue;
      inRange.add(car.id);
      // Reused across clients and ticks: the encoder copies what it compares.
      out[n] = car.wireInto(out[n] ?? ({} as VehicleWire));
      n++;
    }
    let removed = 0;
    for (const id of player.knownVehicles) {
      if (inRange.has(id)) continue;
      this.vehicleRemoved[removed++] = id;
      player.knownVehicles.delete(id);
    }
    for (const id of inRange) player.knownVehicles.add(id);
    counts.vehicles = n;
    counts.vehiclesRemoved = removed;
  }

  vehicleRequest(player: Player, message: VehicleMessage): VehicleReply {
    const deny = (reason: NonNullable<VehicleReply['reason']>): VehicleReply => ({
      t: 'vehicle_result',
      ref: message.ref,
      ok: false,
      reason,
    });
    if (!player.alive) return deny('dead');
    if (message.action === 'enter') {
      if (player.vehicleId !== 0) return deny('already_driving');
      const car = this.vehicles.get(message.vehicle);
      if (!car) return deny('unknown_vehicle');
      if (car.driver !== 0) return deny('taken');
      if (
        distanceToCar(car.state, car.spec, player.body.x, player.body.z) > this.vehicles.enterRange
      )
        return deny('too_far');
      car.driver = player.id;
      player.vehicleId = car.id;
      this.ride(player, car);
      return { t: 'vehicle_result', ref: message.ref, ok: true };
    }
    const car = player.vehicleId ? this.vehicles.get(player.vehicleId) : undefined;
    if (!car) return deny('not_driving');
    if (Math.abs(car.state.speed) > this.vehicles.exitMaxSpeed) return deny('too_fast');
    const spot = exitSpots(car.state, car.spec).find((p) => this.standable(p.x, p.z, car));
    if (!spot) return deny('no_room');
    car.driver = 0;
    player.vehicleId = 0;
    Object.assign(player.body, createBody(spot.x, 0, spot.z));
    this.lagComp.forget(player.id);
    return { t: 'vehicle_result', ref: message.ref, ok: true };
  }

  /** The driver's body sits in the car (shots can still find them through the window). */
  private ride(player: Player, car: Vehicle): void {
    const b = player.body;
    b.x = car.state.x;
    b.z = car.state.z;
    b.y = 0;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    b.onGround = true;
    b.crouching = false;
  }

  /** Lets a player out of the car they drive where they are (death, leaving): the car rolls on. */
  private releaseVehicle(player: Player): void {
    const car = player.vehicleId ? this.vehicles.get(player.vehicleId) : undefined;
    if (car) car.driver = 0;
    player.vehicleId = 0;
  }

  /** Whether a standing body fits at (x, z): no wall, no building, no other car. */
  private standable(x: number, z: number, except: Vehicle): boolean {
    const r = this.movement.radius;
    const n = colliderGridFor(this.collisionMap).query(x - r, z - r, x + r, z + r, this.nearBoxes);
    for (let i = 0; i < n; i++) {
      const b = this.nearBoxes[i] as Aabb;
      const overlaps = x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ;
      if (overlaps && b.maxY > this.movement.stepHeight && b.minY < this.movement.standHeight)
        return false;
    }
    if (Math.abs(x) > this.collisionMap.halfSize || Math.abs(z) > this.collisionMap.halfSize)
      return false;
    for (const car of this.vehicles.all())
      if (car !== except && distanceToCar(car.state, car.spec, x, z) < r) return false;
    return true;
  }

  /** Sends a shot only to players close enough to see or hear it (shooter or impact within range). */
  private broadcastShot(event: Extract<GameEvent, { e: 'shot' }>): void {
    const shooter = this.players.get(event.shooter);
    const range = this.deps.settings.interest.farRange;
    this.shotEvent = event;
    this.shotBytes = encodeServerMessage({ t: 'event', event });
    this.shotRange = range;
    this.shotStamp++;
    if (shooter) this.interest.forEachNear(shooter.body.x, shooter.body.z, range, this.deliverShot);
    this.interest.forEachNear(event.endX, event.endZ, range, this.deliverShot);
  }

  /** Visitor for {@link broadcastShot}: a field, not a closure, so a shot allocates no function. */
  private readonly deliverShot = (id: number): void => {
    const p = this.players.get(id);
    const event = this.shotEvent;
    if (!p || !event || p.shotStamp === this.shotStamp) return;
    const shooter = this.players.get(event.shooter);
    const range = this.shotRange;
    const hears = (x: number, z: number) => Math.hypot(p.body.x - x, p.body.z - z) <= range;
    if (!(shooter && hears(shooter.body.x, shooter.body.z)) && !hears(event.endX, event.endZ))
      return;
    p.shotStamp = this.shotStamp;
    this.queueEvent(p, this.shotBytes);
  };

  /** Holds an encoded event until this player's next snapshot (dummies have no client to tell). */
  private queueEvent(player: Player, bytes: Uint8Array): void {
    // At most 200 per tick: a bundle holds up to 255 parts, one of which is the snapshot.
    if (player.isDummy || player.pendingCount >= 200) return;
    player.pendingEvents[player.pendingCount++] = bytes;
  }

  /** Like {@link broadcast} but delivered with each player's next snapshot instead of at once. */
  private broadcastQueued(event: GameEvent): void {
    const bytes = encodeServerMessage({ t: 'event', event });
    for (const p of this.players.values()) this.queueEvent(p, bytes);
  }

  private broadcast(event: GameEvent, exceptId?: number): void {
    const bytes = encodeServerMessage({ t: 'event', event });
    for (const p of this.players.values()) {
      if (p.id === exceptId) continue;
      p.connection.send(bytes);
      this.traffic.bytes += bytes.length;
      this.traffic.events++;
    }
  }

  private sendTo(
    player: Player,
    message: ServerMessage,
    counts?: {
      readonly entities: number;
      readonly removed: number;
      readonly vehicles?: number;
      readonly vehiclesRemoved?: number;
    },
  ): void {
    // Snapshots go through this client's own encoder: it sends only what changed since the last one.
    let bytes = encodeServerMessage(message, player.snapshots, counts);
    if (message.t === 'snapshot') {
      this.traffic.snapshots++;
      if (player.pendingCount > 0) {
        // Shots and kills since the last snapshot ride in the same frame: one send per client per tick.
        const parts = this.bundleParts;
        parts[0] = bytes;
        for (let i = 0; i < player.pendingCount; i++)
          parts[i + 1] = player.pendingEvents[i] as Uint8Array;
        this.traffic.events += player.pendingCount;
        bytes = encodeBundle(parts, player.pendingCount + 1);
        player.pendingCount = 0;
      }
    } else {
      this.traffic.events++;
    }
    player.connection.send(bytes);
    this.traffic.bytes += bytes.length;
  }

  private allocateId(): number {
    for (let i = 0; i < MAX_ID; i++) {
      const id = this.nextId;
      this.nextId = this.nextId >= MAX_ID ? 1 : this.nextId + 1;
      if (!this.players.has(id)) return id;
    }
    throw new Error('no free player ids');
  }
}

export function flagsOf(player: Player, isProtected = false, aiming = false): number {
  let flags = 0;
  if (aiming) flags |= Flag.Aiming;
  if (player.body.down > RISE_STEPS) flags |= Flag.Down;
  if (isProtected) flags |= Flag.Protected;
  if (player.body.crouching) flags |= Flag.Crouching;
  if (player.body.onGround) flags |= Flag.OnGround;
  if (player.alive) flags |= Flag.Alive;
  if (player.cash > 0) flags |= Flag.Carrying;
  return flagsWithWeapon(flags, player.weaponWire);
}

/** Printable, trimmed, never empty. Names are shown to other players, so no control characters. */
function cleanName(raw: string, id: number): string {
  const cleaned = [...raw]
    .filter((ch) => ch >= ' ' && ch !== '\u007f')
    .join('')
    .trim()
    .slice(0, 20);
  return cleaned.length > 0 ? cleaned : `Player ${id}`;
}

/** Stable 32-bit hash of a string (FNV-1a), used to seed bullet spread. */
function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
