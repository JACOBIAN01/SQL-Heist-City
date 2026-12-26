import type { VehicleKind } from '../config/vehicles';
import type { InputCommand } from '../sim/input';

/**
 * High-rate game messages (binary frames). Challenge messages stay JSON text
 * frames on the same kind of socket; see challengeMessages.ts.
 */

export const MAX_NAME_LENGTH = 24;
/** Longest game ticket on the wire (a one-byte length). */
export const MAX_TICKET_LENGTH = 255;
/** Most commands one INPUT message may carry. */
export const MAX_COMMANDS_PER_MESSAGE = 8;

/**
 * Close code for a socket that sent no join in time. A page busy building the city can miss the
 * deadline even though nothing is wrong (its open event waits behind the work), so the client
 * reconnects with a fresh ticket instead of giving up.
 */
export const CLOSE_JOIN_TIMEOUT = 4009;
/** Close code for a player not heard from for too long: their connection is as good as gone. */
export const CLOSE_IDLE = 4002;

// --- client → server ---------------------------------------------------------

export interface JoinMessage {
  readonly t: 'join';
  readonly protocol: number;
  readonly name: string;
  /** A signed game ticket from the account service; empty when playing without sign-in (development). */
  readonly ticket: string;
}

export interface InputMessage {
  readonly t: 'input';
  readonly commands: readonly InputCommand[];
}

export interface PingMessage {
  readonly t: 'ping';
  /** Client clock, echoed back unchanged to measure round-trip time. */
  readonly clientTime: number;
}

/**
 * Low-rate messages (SQL tasks, interactions, inventory) travel as JSON text
 * inside a binary frame: the hot path stays compact and the rest stays
 * readable. The payload is validated by its own zod schema on arrival.
 */
export interface JsonMessage {
  readonly t: 'json';
  readonly text: string;
}

/** Largest JSON payload either side accepts: a 5 000-character query still fits in UTF-8. */
export const MAX_JSON_BYTES = 24 * 1024;

export type ClientMessage = JoinMessage | InputMessage | PingMessage | JsonMessage;

// --- server → client ---------------------------------------------------------

export interface WelcomeMessage {
  readonly t: 'welcome';
  readonly playerId: number;
  readonly tick: number;
  readonly tickRate: number;
  readonly mapId: string;
}

/** State flags packed in two bytes. */
export const Flag = {
  Crouching: 1,
  OnGround: 2,
  Alive: 4,
  /** Spawn protection: cannot be hurt. */
  Protected: 16,
  /** Carrying cash: others see a bag on the back. */
  Carrying: 32,
  /** Aiming or just fired: the body faces the crosshair instead of where it runs (40.7). */
  Aiming: 256,
  /** Knocked off their feet and not getting up yet (40.11). */
  Down: 512,
  /** Changing a magazine (42.5). */
  Reloading: 1024,
  /** On the phone: working on a question (45.2). Others see it, and that it is a good moment. */
  Phone: 2048,
} as const;

/** Spare flag bits that carry which gun a player holds (0 = none, 1–5 = WEAPON_IDS order) so others can draw it. */
const WEAPON_BITS = [8, 64, 128] as const;

export function flagsWithWeapon(flags: number, weaponWire: number): number {
  let out = flags;
  WEAPON_BITS.forEach((bit, i) => {
    if ((weaponWire >> i) & 1) out |= bit;
  });
  return out;
}

export function weaponOfFlags(flags: number): number {
  let wire = 0;
  WEAPON_BITS.forEach((bit, i) => {
    if (flags & bit) wire |= 1 << i;
  });
  return wire;
}

/** The receiving player's own full state: enough to rewind and replay prediction. */
export interface SelfState {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly flags: number;
  readonly hp: number;
  /** Weapon held: 0 = none, else 1 + its index in WEAPON_IDS. */
  readonly weapon: number;
  /** Rounds left in the magazine. */
  readonly ammo: number;
  /** The vehicle this player is driving, 0 when on foot. */
  readonly vehicle: number;
  /** Simulation steps left on the ground after a knockdown (0, the default: on your feet). */
  readonly down?: number;
  /** Rounds in reserve for the gun in hand (42.5). */
  readonly spare?: number;
  /** In cover and leaning (42.2), as in `BodyState`. */
  readonly cover?: number;
  readonly lean?: number;
}

export interface EntityState {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly flags: number;
  readonly hp: number;
}

/**
 * A car as the client sees it. Sent in full whenever anything about it
 * changed (cars are few; a parked one costs nothing after the first time).
 */
export interface VehicleWire {
  readonly id: number;
  readonly kind: VehicleKind;
  /** Which look within the kind (the client maps it to a model). */
  readonly variant: number;
  readonly x: number;
  /** Height of its wheels, m; 0 on the flat. */
  readonly y: number;
  readonly z: number;
  /** Climbing or falling, m/s; 0 on the flat. */
  readonly vy: number;
  readonly yaw: number;
  /** Front-wheel angle, rad. */
  readonly steer: number;
  /** m/s along the car's forward. */
  readonly speed: number;
  /** Player driving it, 0 when empty. */
  readonly driver: number;
  /** m/s to the car's right: it is sliding (0 or absent while the tyres hold). */
  readonly slide: number;
  /** Health in percent (41.4); at 0 it burns, then it is a wreck. */
  readonly hp: number;
  /** {@link VehicleFlag} bits. */
  readonly flags: number;
  /** Player ids in the other seats, 0 for an empty one; absent when nobody is. */
  readonly passengers?: readonly number[];
}

/** What else is true of a car. The codec keeps bits 32, 64 and 128 for itself. */
export const VehicleFlag = {
  /** Somebody of the city's own is at the wheel. */
  Traffic: 1,
  /** Lights and siren on. */
  Siren: 2,
  Burning: 4,
  Wreck: 8,
  /** Drove over spikes: slow and slippery (44.5). */
  Flat: 16,
} as const;

export interface SnapshotMessage {
  readonly t: 'snapshot';
  readonly tick: number;
  /** Last of *your* input sequence numbers the server has applied. */
  readonly ackSeq: number;
  readonly self: SelfState;
  /**
   * Other players whose state changed since the last snapshot *this client* got
   * (area of interest + change detection decide who is listed). Anyone not
   * listed and not removed is unchanged.
   */
  readonly entities: readonly EntityState[];
  /** Players that left this client's area of interest: forget them. */
  readonly removed: readonly number[];
  /** Cars that changed since this client's last snapshot (or came into range). */
  readonly vehicles: readonly VehicleWire[];
  /** Cars that left this client's area of interest. */
  readonly vehiclesRemoved: readonly number[];
}

export type HitKind = 'miss' | 'body' | 'head';

export interface ShotEvent {
  readonly e: 'shot';
  readonly shooter: number;
  /** Where the bullet ended (target, wall or max range): the tracer is drawn to here. */
  readonly endX: number;
  readonly endY: number;
  readonly endZ: number;
  readonly hit: HitKind;
  /** Player id hit, or 0 when nothing was. */
  readonly target: number;
}

export interface KillEvent {
  readonly e: 'kill';
  readonly killer: number;
  readonly victim: number;
}

/** Somebody swung a fist (40.12). */
export interface PunchEvent {
  readonly e: 'punch';
  readonly by: number;
  /** Player id hit, or 0 when it met only air. */
  readonly target: number;
}

/** Something blew up (41.4). */
export interface BlastEvent {
  readonly e: 'blast';
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Whose side somebody computer-driven is on, as their clothes show it. The order is the wire format. */
export const UNIFORMS = ['guard', 'police', 'swat'] as const;
export type Uniform = (typeof UNIFORMS)[number];

export interface PlayerJoinedEvent {
  readonly e: 'joined';
  readonly id: number;
  readonly name: string;
  /** Only for guards and officers. Names prove nothing: a student may call themselves "Police". */
  readonly uniform?: Uniform;
}

export interface PlayerLeftEvent {
  readonly e: 'left';
  readonly id: number;
}

export type GameEvent =
  ShotEvent | KillEvent | PunchEvent | BlastEvent | PlayerJoinedEvent | PlayerLeftEvent;

export interface EventMessage {
  readonly t: 'event';
  readonly event: GameEvent;
}

export interface PongMessage {
  readonly t: 'pong';
  readonly clientTime: number;
  readonly tick: number;
}

export type ServerMessage =
  WelcomeMessage | SnapshotMessage | EventMessage | PongMessage | JsonMessage;
