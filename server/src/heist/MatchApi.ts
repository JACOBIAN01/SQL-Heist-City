import type { AnomalyKind } from '../game/AnomalyLog';
import type { ClassMatchConfig } from '../classes/ClassMatchConfig';
import type {
  GameMap,
  InputCommand,
  JsonServerMessage,
  ParkedCar,
  SpawnPoint,
  VehicleMessage,
  VehicleReply,
  WeaponSpec,
  Uniform,
} from '@heist/shared';
import type { Player } from '../game/Player';
import type { Vehicle } from '../game/VehicleFleet';

/**
 * The cars, for rules that put some on the street (44.1). Narrow (SOLID: I — Why: the police need
 * a car and a seat in it, not the whole car system).
 */
export interface Garage {
  all(): Iterable<Vehicle>;
  get(id: number): Vehicle | undefined;
  /** A police car with its siren on. */
  addPatrol(at: ParkedCar): Vehicle;
  remove(id: number): void;
  board(player: Player, car: Vehicle): boolean;
  stepOut(player: Player): void;
}

/**
 * What the heist rules may do to a match. A narrow interface (SOLID: I + D —
 * Why: the rules are tested against a small fake instead of a whole Match,
 * and they cannot reach into tick internals).
 */
export interface MatchApi {
  readonly tick: number;
  readonly tickRate: number;
  readonly maxHp: number;
  /** Heist maps start everyone unarmed. */
  readonly unarmedStart: boolean;
  weaponSpec(id: string): WeaponSpec | undefined;
  /** Spare magazines an earned gun comes with and a refill tops up to (42.5). */
  readonly spareMagazines: number;
  /** Every gun's numbers (sent to each client on join). */
  readonly weapons: Readonly<Record<string, WeaponSpec>>;
  /** Re-reads combat settings the admin changed and tells every client (between rounds). */
  refreshCombat(): void;
  /** Re-reads heist, car and time-of-day settings the admin changed and tells every client (between rounds). */
  refreshWorld(): void;
  /** Sends one player the car and time-of-day numbers (on join). */
  sendWorld(player: Player): void;
  readonly map: GameMap;
  readonly garage: Garage;
  /** The class this match serves, if it is a class room. */
  readonly classInfo: ClassMatchConfig | undefined;
  getPlayer(id: number): Player | undefined;
  playerList(): Iterable<Player>;
  /** Players within `radius` metres of a point on the ground plane (alive or not). */
  playersNear(x: number, z: number, radius: number): Player[];
  /** Adds a bank guard standing on `floor`; the guard system drives it (Phase 29.3). */
  addGuard(
    name: string,
    spot: SpawnPoint,
    floor: number,
    weapon: string,
    uniform?: Uniform,
  ): Player;
  /** Takes a computer-driven player out of the match (a police officer who is no longer needed). */
  removeNpc(player: Player): void;
  /** Queues moves for a computer-driven player, as a client would send them. */
  drive(player: Player, commands: readonly InputCommand[]): void;
  /** One JSON message to one player. */
  sendJson(player: Player, message: JsonServerMessage): void;
  /** Same message to every player. */
  broadcastJson(message: JsonServerMessage): void;
  /** The map movement and shots collide with right now (vault doors open and close). */
  setCollisionMap(map: GameMap): void;
  /** A new round: every player back to full health, empty-handed, alive, at a street spawn, with a clean score. */
  resetPlayersForRound(): void;
  /** Notes something an honest client never does (already refused); see AnomalyLog. */
  reportAnomaly(player: Player, kind: AnomalyKind, detail?: Record<string, unknown>): void;
  /** Starts a player's life again at the hospital, with what everyone starts with (an arrest). */
  startOver(player: Player): void;
  /** Moves a player instantly (elevators); their velocity is cleared. */
  teleport(player: Player, x: number, y: number, z: number): void;
  /** Get into or out of a car; the match checks range, speed and room to step out. */
  vehicleRequest(player: Player, message: VehicleMessage): VehicleReply;
}
