import { CodecError, type Reader } from './binary';
import { VEHICLE_KINDS } from '../config/vehicles';
import type { EntityState, SelfState, SnapshotMessage, VehicleWire } from './gameMessages';

/**
 * Compact snapshots for bandwidth (docs/api-protocol.md).
 *
 * Other players are sent as *changes* against what this client already has:
 * a stationary player costs nothing, a walking one a few bytes. This relies on
 * ordered, reliable delivery (WebSocket/TCP): the server and the client keep
 * identical baselines, so nothing needs acknowledging.
 *
 * Values are quantised on the wire (positions 2 cm in int16 → ±655 m, yaw 1.4°,
 * pitch 1.2°). Both sides keep the *quantised* numbers as the baseline, so
 * they can never drift apart.
 */

export const POSITION_UNIT = 0.02;
const POS_LIMIT = 32767;
const VELOCITY_UNIT = 0.001;

const enum Change {
  PosDelta = 1,
  PosAbs = 2,
  Yaw = 4,
  Pitch = 8,
  Flags = 16,
  Hp = 32,
  /** As PosDelta, on the flat: two bytes, no height. */
  PosFlat = 64,
}

/** What about a car follows its id and this byte, in this order. */
const enum CarChange {
  /** x and z as signed bytes, against what the client has. */
  PosDelta = 1,
  /** x and z in full (i16). */
  PosAbs = 2,
  Yaw = 4,
  Steer = 8,
  Speed = 16,
  Driver = 32,
  /** look, hp and flags: they change together or hardly ever. */
  State = 64,
  /** Slide, passengers and height: of these, the ones the flags say it has. */
  Extra = 128,
}
/** What a car the client does not know must come with (Extra only if its flags ask for it). */
const WHOLE_CAR =
  CarChange.PosAbs |
  CarChange.Yaw |
  CarChange.Steer |
  CarChange.Speed |
  CarChange.Driver |
  CarChange.State;

interface Quantised {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  flags: number;
  hp: number;
}

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;

const qPos = (m: number): number =>
  Math.max(-POS_LIMIT - 1, Math.min(POS_LIMIT, Math.round(m / POSITION_UNIT)));
const qYaw = (rad: number): number => Math.round(((((rad % TAU) + TAU) % TAU) / TAU) * 256) & 255;
const qPitch = (rad: number): number =>
  Math.round((Math.max(-HALF_PI, Math.min(HALF_PI, rad)) / HALF_PI) * 127);

function toEntity(id: number, q: Quantised): EntityState {
  return {
    id,
    x: q.x * POSITION_UNIT,
    y: q.y * POSITION_UNIT,
    z: q.z * POSITION_UNIT,
    yaw: (q.yaw / 256) * TAU,
    pitch: (q.pitch / 127) * HALF_PI,
    flags: q.flags,
    hp: q.hp,
  };
}

/** Header: tick u32, ackSeq u16, self (f32×3 position, i16×3 velocity in mm/s, flags u16, hp, weapon, ammo, vehicle u16, down, spare rounds u8, cover u8, lean i8), counts u8 ×2. */
const SELF_BYTES = 12 + 6 + 5 + 2 + 4;

/**
 * Car on the wire: id u16, what changed u8 ({@link CarChange}), then only that: x z i8 (or i16),
 * yaw u16, steer i8, speed i16, driver u16, state (look u8 = kind × 16 + variant, hp u8, flags u8),
 * extra (slide i16, passengers u16 × 3, height i16 and climb i16, each only when its flag bit is
 * set). A car on a straight road costs 5 bytes, a new one 17.
 */
/** Bits of the flags byte the codec uses itself, above the ones in {@link VehicleFlag}. */
const HAS_HEIGHT = 32;
const HAS_SLIDE = 64;
const HAS_PASSENGERS = 128;
const OWN_BITS = HAS_HEIGHT | HAS_SLIDE | HAS_PASSENGERS;
const STEER_UNIT = 0.01;
const SPEED_UNIT = 0.01;
const MAX_VARIANT = 15;

interface QuantisedVehicle {
  look: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  steer: number;
  speed: number;
  slide: number;
  driver: number;
  hp: number;
  flags: number;
  p1: number;
  p2: number;
  p3: number;
}

const NO_CAR: Readonly<QuantisedVehicle> = {
  look: 0,
  x: 0,
  y: 0,
  z: 0,
  vy: 0,
  yaw: 0,
  steer: 0,
  speed: 0,
  slide: 0,
  driver: 0,
  hp: 0,
  flags: 0,
  p1: 0,
  p2: 0,
  p3: 0,
};

const qYaw16 = (rad: number): number =>
  Math.round(((((rad % TAU) + TAU) % TAU) / TAU) * 65536) & 0xffff;
const clampInt = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));

function quantiseVehicle(v: VehicleWire, out: QuantisedVehicle): QuantisedVehicle {
  out.look = VEHICLE_KINDS.indexOf(v.kind) * 16 + Math.min(MAX_VARIANT, v.variant);
  out.x = qPos(v.x);
  out.y = qPos(v.y);
  out.z = qPos(v.z);
  out.vy = clampInt(v.vy / SPEED_UNIT, -32768, 32767);
  out.yaw = qYaw16(v.yaw);
  out.steer = clampInt(v.steer / STEER_UNIT, -127, 127);
  out.speed = clampInt(v.speed / SPEED_UNIT, -32768, 32767);
  out.slide = clampInt((v.slide ?? 0) / SPEED_UNIT, -32768, 32767);
  out.driver = v.driver;
  out.hp = clampInt(v.hp ?? 100, 0, 255);
  out.p1 = v.passengers?.[0] ?? 0;
  out.p2 = v.passengers?.[1] ?? 0;
  out.p3 = v.passengers?.[2] ?? 0;
  out.flags =
    ((v.flags ?? 0) & ~OWN_BITS) |
    (out.y !== 0 || out.vy !== 0 ? HAS_HEIGHT : 0) |
    (out.slide !== 0 ? HAS_SLIDE : 0) |
    (out.p1 || out.p2 || out.p3 ? HAS_PASSENGERS : 0);
  return out;
}

function vehicleOf(id: number, q: QuantisedVehicle): VehicleWire {
  const kind = VEHICLE_KINDS[q.look >> 4];
  if (!kind) throw new CodecError('unknown vehicle kind');
  return {
    id,
    kind,
    variant: q.look & 15,
    x: q.x * POSITION_UNIT,
    y: q.y * POSITION_UNIT,
    z: q.z * POSITION_UNIT,
    vy: q.vy * SPEED_UNIT,
    yaw: (q.yaw / 65536) * TAU,
    steer: q.steer * STEER_UNIT,
    speed: q.speed * SPEED_UNIT,
    driver: q.driver,
    slide: q.slide * SPEED_UNIT,
    hp: q.hp,
    flags: q.flags & ~OWN_BITS,
    ...(q.flags & HAS_PASSENGERS ? { passengers: [q.p1, q.p2, q.p3] } : {}),
  };
}

const small = (d: number): boolean => d >= -127 && d <= 127;

/** What a client that has `a` must be told to have `b`; 0 when it is up to date. */
function carChanges(a: QuantisedVehicle, b: QuantisedVehicle): number {
  let mask = 0;
  if (a.x !== b.x || a.z !== b.z)
    mask |= small(b.x - a.x) && small(b.z - a.z) ? CarChange.PosDelta : CarChange.PosAbs;
  if (a.yaw !== b.yaw) mask |= CarChange.Yaw;
  if (a.steer !== b.steer) mask |= CarChange.Steer;
  if (a.speed !== b.speed) mask |= CarChange.Speed;
  if (a.driver !== b.driver) mask |= CarChange.Driver;
  if (a.look !== b.look || a.hp !== b.hp || a.flags !== b.flags) mask |= CarChange.State;
  // What a car no longer has needs no bytes: its flag is gone, and with it the value.
  const has = (bit: number) => (b.flags & bit) !== 0;
  if (
    (has(HAS_SLIDE) && a.slide !== b.slide) ||
    (has(HAS_PASSENGERS) && (a.p1 !== b.p1 || a.p2 !== b.p2 || a.p3 !== b.p3)) ||
    (has(HAS_HEIGHT) && (a.y !== b.y || a.vy !== b.vy))
  )
    mask |= CarChange.Extra;
  return mask;
}

/**
 * The car a driver predicts must arrive exactly as the server holds it, so
 * the server simulates on these same quantised values (see quantiseVehicleState).
 */
export function quantiseVehicleState(state: {
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  steer: number;
  speed: number;
  slide: number;
}): void {
  state.x = qPos(state.x) * POSITION_UNIT;
  state.y = qPos(state.y) * POSITION_UNIT;
  state.z = qPos(state.z) * POSITION_UNIT;
  state.vy = clampInt(state.vy / SPEED_UNIT, -32768, 32767) * SPEED_UNIT;
  state.yaw = (qYaw16(state.yaw) / 65536) * TAU;
  state.steer = clampInt(state.steer / STEER_UNIT, -127, 127) * STEER_UNIT;
  state.speed = clampInt(state.speed / SPEED_UNIT, -32768, 32767) * SPEED_UNIT;
  state.slide = clampInt(state.slide / SPEED_UNIT, -32768, 32767) * SPEED_UNIT;
}
const MAX_ENTITIES = 255;

const velocityToWire = (v: number): number =>
  Math.max(-32768, Math.min(32767, Math.round(v / VELOCITY_UNIT)));

/** Shared scratch space: a snapshot is written here, then copied out once at its exact size. */
const scratch = new Uint8Array(16384);
const scratchView = new DataView(scratch.buffer);

/**
 * One per client on the server. Remembers what that client has been told and
 * writes only what changed. Entities `removed` are forgotten (they left the
 * client's area of interest); the client drops them on the same message.
 *
 * This runs for every client every tick, so it allocates nothing but the
 * output bytes: values are compared as plain numbers, baselines are updated in
 * place, and the message is assembled in shared scratch memory.
 * Pattern: Object Pool (scratch buffer, in-place baselines) — Why: keeps the
 * garbage collector quiet during a 100-player tick.
 */
export class SnapshotEncoder {
  private readonly baseline = new Map<number, Quantised>();
  private readonly vehicleBaseline = new Map<number, QuantisedVehicle>();
  private readonly vehicleScratch: QuantisedVehicle = { ...NO_CAR };

  /** Entities with a record for the client right now (for tests and metrics). */
  get known(): number {
    return this.baseline.size;
  }

  /**
   * `entityCount` / `removedCount` let a caller reuse longer arrays and say how many
   * entries are live, instead of shrinking and regrowing them every tick.
   */
  encode(
    message: SnapshotMessage,
    writeType: number,
    entityCount = message.entities.length,
    removedCount = message.removed.length,
    vehicleCount = message.vehicles.length,
    vehicleRemovedCount = message.vehiclesRemoved.length,
  ): Uint8Array {
    const { entities, removed } = message;
    if (
      entityCount > MAX_ENTITIES ||
      removedCount > MAX_ENTITIES ||
      vehicleCount > MAX_ENTITIES ||
      vehicleRemovedCount > MAX_ENTITIES
    ) {
      throw new CodecError('too many entities in one snapshot');
    }
    const v = scratchView;
    let o = 0;
    v.setUint8(o++, writeType);
    v.setUint32(o, message.tick, true);
    o += 4;
    v.setUint16(o, message.ackSeq, true);
    o += 2;
    const s = message.self;
    v.setFloat32(o, s.x, true);
    v.setFloat32(o + 4, s.y, true);
    v.setFloat32(o + 8, s.z, true);
    v.setInt16(o + 12, velocityToWire(s.vx), true);
    v.setInt16(o + 14, velocityToWire(s.vy), true);
    v.setInt16(o + 16, velocityToWire(s.vz), true);
    v.setUint16(o + 18, s.flags, true);
    v.setUint8(o + 20, s.hp);
    v.setUint8(o + 21, s.weapon);
    v.setUint8(o + 22, Math.min(255, s.ammo));
    v.setUint16(o + 23, s.vehicle, true);
    v.setUint8(o + 25, s.down ?? 0);
    v.setUint8(o + 26, Math.min(255, s.spare ?? 0));
    v.setUint8(o + 27, s.cover ?? 0);
    v.setInt8(o + 28, s.lean ?? 0);
    o += SELF_BYTES;
    const countAt = o;
    o += 2; // entity and removed counts, filled in below
    let written = 0;

    for (let i = 0; i < entityCount; i++) {
      const e = entities[i] as EntityState;
      const qx = qPos(e.x);
      const qy = qPos(e.y);
      const qz = qPos(e.z);
      const qyaw = qYaw(e.yaw);
      const qpitch = qPitch(e.pitch);
      let base = this.baseline.get(e.id);
      let mask = 0;
      let dx = 0;
      let dy = 0;
      let dz = 0;
      if (!base) {
        mask = Change.PosAbs | Change.Yaw | Change.Pitch | Change.Flags | Change.Hp;
        base = { x: qx, y: qy, z: qz, yaw: qyaw, pitch: qpitch, flags: e.flags, hp: e.hp };
        this.baseline.set(e.id, base);
      } else {
        dx = qx - base.x;
        dy = qy - base.y;
        dz = qz - base.z;
        if (dx !== 0 || dy !== 0 || dz !== 0) {
          mask |=
            small(dx) && small(dy) && small(dz)
              ? dy === 0
                ? Change.PosFlat
                : Change.PosDelta
              : Change.PosAbs;
        }
        if (qyaw !== base.yaw) mask |= Change.Yaw;
        if (qpitch !== base.pitch) mask |= Change.Pitch;
        if (e.flags !== base.flags) mask |= Change.Flags;
        if (e.hp !== base.hp) mask |= Change.Hp;
      }
      if (mask === 0) continue; // nothing new for this client

      v.setUint16(o, e.id, true);
      v.setUint8(o + 2, mask);
      o += 3;
      if (mask & Change.PosDelta) {
        v.setInt8(o++, dx);
        v.setInt8(o++, dy);
        v.setInt8(o++, dz);
      }
      if (mask & Change.PosFlat) {
        v.setInt8(o++, dx);
        v.setInt8(o++, dz);
      }
      if (mask & Change.PosAbs) {
        v.setInt16(o, qx, true);
        v.setInt16(o + 2, qy, true);
        v.setInt16(o + 4, qz, true);
        o += 6;
      }
      if (mask & Change.Yaw) v.setUint8(o++, qyaw);
      if (mask & Change.Pitch) v.setInt8(o++, qpitch);
      if (mask & Change.Flags) {
        v.setUint16(o, e.flags, true);
        o += 2;
      }
      if (mask & Change.Hp) v.setUint8(o++, e.hp);
      base.x = qx;
      base.y = qy;
      base.z = qz;
      base.yaw = qyaw;
      base.pitch = qpitch;
      base.flags = e.flags;
      base.hp = e.hp;
      written++;
    }
    for (let i = 0; i < removedCount; i++) {
      const id = removed[i] as number;
      v.setUint16(o, id, true);
      o += 2;
      this.baseline.delete(id);
    }
    v.setUint8(countAt, written);
    v.setUint8(countAt + 1, removedCount);

    // Cars: what changed about them for this client.
    const carCountAt = o;
    o += 2;
    let carsWritten = 0;
    for (let i = 0; i < vehicleCount; i++) {
      const car = message.vehicles[i] as VehicleWire;
      const q = quantiseVehicle(car, this.vehicleScratch);
      const base = this.vehicleBaseline.get(car.id);
      const mask = base
        ? carChanges(base, q)
        : WHOLE_CAR | (q.flags & (HAS_SLIDE | HAS_PASSENGERS | HAS_HEIGHT) ? CarChange.Extra : 0);
      if (mask === 0) continue;
      v.setUint16(o, car.id, true);
      v.setUint8(o + 2, mask);
      o += 3;
      if (base && mask & CarChange.PosDelta) {
        v.setInt8(o++, q.x - base.x);
        v.setInt8(o++, q.z - base.z);
      }
      if (mask & CarChange.PosAbs) {
        v.setInt16(o, q.x, true);
        v.setInt16(o + 2, q.z, true);
        o += 4;
      }
      if (mask & CarChange.Yaw) {
        v.setUint16(o, q.yaw, true);
        o += 2;
      }
      if (mask & CarChange.Steer) v.setInt8(o++, q.steer);
      if (mask & CarChange.Speed) {
        v.setInt16(o, q.speed, true);
        o += 2;
      }
      if (mask & CarChange.Driver) {
        v.setUint16(o, q.driver, true);
        o += 2;
      }
      if (mask & CarChange.State) {
        v.setUint8(o, q.look);
        v.setUint8(o + 1, q.hp);
        v.setUint8(o + 2, q.flags);
        o += 3;
      }
      if (mask & CarChange.Extra) {
        if (q.flags & HAS_SLIDE) {
          v.setInt16(o, q.slide, true);
          o += 2;
        }
        if (q.flags & HAS_PASSENGERS) {
          v.setUint16(o, q.p1, true);
          v.setUint16(o + 2, q.p2, true);
          v.setUint16(o + 4, q.p3, true);
          o += 6;
        }
        if (q.flags & HAS_HEIGHT) {
          v.setInt16(o, q.y, true);
          v.setInt16(o + 2, q.vy, true);
          o += 4;
        }
      }
      if (base) Object.assign(base, q);
      else this.vehicleBaseline.set(car.id, { ...q });
      carsWritten++;
    }
    for (let i = 0; i < vehicleRemovedCount; i++) {
      const id = message.vehiclesRemoved[i] as number;
      v.setUint16(o, id, true);
      o += 2;
      this.vehicleBaseline.delete(id);
    }
    v.setUint8(carCountAt, carsWritten);
    v.setUint8(carCountAt + 1, vehicleRemovedCount);
    return scratch.slice(0, o);
  }
}

/** The client's mirror of {@link SnapshotEncoder}: rebuilds absolute states from changes. */
export class SnapshotDecoder {
  private readonly baseline = new Map<number, Quantised>();
  private readonly vehicleBaseline = new Map<number, QuantisedVehicle>();

  decode(r: Reader): SnapshotMessage {
    const tick = r.u32();
    const ackSeq = r.u16();
    const self: SelfState = {
      x: r.f32(),
      y: r.f32(),
      z: r.f32(),
      vx: r.i16() * VELOCITY_UNIT,
      vy: r.i16() * VELOCITY_UNIT,
      vz: r.i16() * VELOCITY_UNIT,
      flags: r.u16(),
      hp: r.u8(),
      weapon: r.u8(),
      ammo: r.u8(),
      vehicle: r.u16(),
      down: r.u8(),
      spare: r.u8(),
      cover: r.u8(),
      lean: r.i8(),
    };
    const count = r.u8();
    const removedCount = r.u8();
    const entities: EntityState[] = [];
    for (let i = 0; i < count; i++) {
      const id = r.u16();
      const mask = r.u8();
      let q = this.baseline.get(id);
      if (!q) {
        // A change against nothing is only valid as a full record.
        if (
          !(mask & Change.PosAbs) ||
          !(mask & Change.Yaw) ||
          !(mask & Change.Pitch) ||
          !(mask & Change.Flags) ||
          !(mask & Change.Hp)
        ) {
          throw new CodecError('entity update without a baseline');
        }
        q = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, flags: 0, hp: 0 };
        this.baseline.set(id, q);
      }
      if (mask & Change.PosDelta) {
        q.x += r.i8();
        q.y += r.i8();
        q.z += r.i8();
      }
      if (mask & Change.PosFlat) {
        q.x += r.i8();
        q.z += r.i8();
      }
      if (mask & Change.PosAbs) {
        q.x = r.i16();
        q.y = r.i16();
        q.z = r.i16();
      }
      if (mask & Change.Yaw) q.yaw = r.u8();
      if (mask & Change.Pitch) q.pitch = r.i8();
      if (mask & Change.Flags) q.flags = r.u16();
      if (mask & Change.Hp) q.hp = r.u8();
      entities.push(toEntity(id, q));
    }
    const removed: number[] = [];
    for (let i = 0; i < removedCount; i++) {
      const id = r.u16();
      removed.push(id);
      this.baseline.delete(id);
    }
    const carCount = r.u8();
    const carRemovedCount = r.u8();
    const vehicles: VehicleWire[] = [];
    for (let i = 0; i < carCount; i++) {
      const id = r.u16();
      vehicles.push(vehicleOf(id, this.readVehicle(r, id)));
    }
    const vehiclesRemoved: number[] = [];
    for (let i = 0; i < carRemovedCount; i++) {
      const id = r.u16();
      vehiclesRemoved.push(id);
      this.vehicleBaseline.delete(id);
    }
    r.end();
    return { t: 'snapshot', tick, ackSeq, self, entities, removed, vehicles, vehiclesRemoved };
  }

  /** Brings what is known of car `id` up to date with the changes that come next. */
  private readVehicle(r: Reader, id: number): QuantisedVehicle {
    const mask = r.u8();
    let q = this.vehicleBaseline.get(id);
    if (!q) {
      // A change against nothing is only valid as a full record.
      if ((mask & WHOLE_CAR) !== WHOLE_CAR) throw new CodecError('car update without a baseline');
      q = { ...NO_CAR };
      this.vehicleBaseline.set(id, q);
    }
    if (mask & CarChange.PosDelta) {
      q.x += r.i8();
      q.z += r.i8();
    }
    if (mask & CarChange.PosAbs) {
      q.x = r.i16();
      q.z = r.i16();
    }
    if (mask & CarChange.Yaw) q.yaw = r.u16();
    if (mask & CarChange.Steer) q.steer = r.i8();
    if (mask & CarChange.Speed) q.speed = r.i16();
    if (mask & CarChange.Driver) q.driver = r.u16();
    if (mask & CarChange.State) {
      q.look = r.u8();
      q.hp = r.u8();
      q.flags = r.u8();
      if (!(q.flags & HAS_SLIDE)) q.slide = 0;
      if (!(q.flags & HAS_PASSENGERS)) q.p1 = q.p2 = q.p3 = 0;
      if (!(q.flags & HAS_HEIGHT)) q.y = q.vy = 0;
    }
    if (mask & CarChange.Extra) {
      if (q.flags & HAS_SLIDE) q.slide = r.i16();
      if (q.flags & HAS_PASSENGERS) {
        q.p1 = r.u16();
        q.p2 = r.u16();
        q.p3 = r.u16();
      }
      if (q.flags & HAS_HEIGHT) {
        q.y = r.i16();
        q.vy = r.i16();
      }
    }
    return q;
  }
}
