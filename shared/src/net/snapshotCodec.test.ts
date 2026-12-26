import { describe, expect, it } from 'vitest';
import { SeededRng } from '../random/Rng';
import { CodecError, Reader } from './binary';
import { decodeServerMessage, encodeServerMessage } from './codec';
import { Flag, type EntityState, type SnapshotMessage, type VehicleWire } from './gameMessages';
import {
  POSITION_UNIT,
  quantiseVehicleState,
  SnapshotDecoder,
  SnapshotEncoder,
} from './snapshotCodec';

const self = {
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  flags: Flag.Alive,
  hp: 100,
  weapon: 3,
  ammo: 20,
  vehicle: 0,
};
const ent = (id: number, over: Partial<EntityState> = {}): EntityState => ({
  id,
  x: 10,
  y: 0,
  z: 20,
  yaw: 1,
  pitch: 0,
  flags: Flag.Alive | Flag.OnGround,
  hp: 100,
  ...over,
});
const snap = (
  tick: number,
  entities: EntityState[],
  removed: number[] = [],
  vehicles: VehicleWire[] = [],
  vehiclesRemoved: number[] = [],
): SnapshotMessage => ({
  t: 'snapshot',
  tick,
  ackSeq: tick,
  self,
  entities,
  removed,
  vehicles,
  vehiclesRemoved,
});

/** A server/client pair that share baselines, as over one WebSocket. */
function link() {
  const encoder = new SnapshotEncoder();
  const decoder = new SnapshotDecoder();
  return {
    encoder,
    send: (m: SnapshotMessage) => {
      const bytes = encodeServerMessage(m, encoder);
      const out = decodeServerMessage(bytes, decoder);
      if (out.t !== 'snapshot') throw new Error('not a snapshot');
      return { bytes: bytes.length, out };
    },
  };
}

describe('delta snapshots', () => {
  it('sends a new entity in full, then nothing while it stands still', () => {
    const { send } = link();
    const first = send(snap(1, [ent(2)]));
    expect(first.out.entities).toHaveLength(1);
    const second = send(snap(2, [ent(2)]));
    expect(second.out.entities).toHaveLength(0);
    expect(second.bytes).toBeLessThan(first.bytes);
  });

  it('sends a small step as a 2-byte position delta, 3 bytes when it goes up or down', () => {
    const { send } = link();
    send(snap(1, [ent(2)]));
    const empty = send(snap(2, [])).bytes;
    const moved = send(snap(3, [ent(2, { x: 10.3, z: 20.1 })]));
    expect(moved.bytes - empty).toBe(2 + 1 + 2); // id, mask, dx dz
    expect(moved.out.entities[0]?.x).toBeCloseTo(10.3, 1);
    expect(moved.out.entities[0]?.z).toBeCloseTo(20.1, 1);
    const climbed = send(snap(4, [ent(2, { x: 10.3, y: 0.5, z: 20.1 })]));
    expect(climbed.bytes - empty).toBe(2 + 1 + 3); // id, mask, dx dy dz
    expect(climbed.out.entities[0]?.y).toBeCloseTo(0.5, 1);
  });

  it('falls back to absolute position for jumps bigger than a delta can hold (a respawn)', () => {
    const { send } = link();
    send(snap(1, [ent(2)]));
    const jumped = send(snap(2, [ent(2, { x: 200, z: -150 })]));
    expect(jumped.out.entities[0]?.x).toBeCloseTo(200, 1);
    expect(jumped.out.entities[0]?.z).toBeCloseTo(-150, 1);
  });

  it('carries flags beyond the first byte (the aiming stance)', () => {
    const { send } = link();
    const flags = Flag.Alive | Flag.Aiming;
    expect(send(snap(1, [ent(2, { flags })])).out.entities[0]?.flags).toBe(flags);
  });

  it('sends only the fields that changed', () => {
    const { send } = link();
    send(snap(1, [ent(2)]));
    const empty = send(snap(2, [])).bytes;
    const hurt = send(snap(3, [ent(2, { hp: 60 })]));
    expect(hurt.bytes - empty).toBe(2 + 1 + 1);
    expect(hurt.out.entities[0]?.hp).toBe(60);
    expect(hurt.out.entities[0]?.x).toBeCloseTo(10, 1);
  });

  it('forgets removed entities on both sides, so a returner is sent in full again', () => {
    const { send, encoder } = link();
    send(snap(1, [ent(2)]));
    expect(encoder.known).toBe(1);
    const gone = send(snap(2, [], [2]));
    expect(gone.out.removed).toEqual([2]);
    expect(encoder.known).toBe(0);
    const back = send(snap(3, [ent(2, { x: 11 })]));
    expect(back.out.entities).toHaveLength(1);
    expect(back.out.entities[0]?.x).toBeCloseTo(11, 1);
  });

  it('keeps clients independent: each sees its own baseline', () => {
    const a = link();
    const b = link();
    a.send(snap(1, [ent(2)]));
    // b has never heard of entity 2, so it still gets the full record.
    expect(b.send(snap(1, [ent(2)])).out.entities).toHaveLength(1);
  });

  it('is far smaller than the old fixed 20-byte records for moving crowds', () => {
    const { send } = link();
    const crowd = (t: number) =>
      Array.from({ length: 30 }, (_, i) =>
        ent(i + 1, { x: i * 3 + t * 0.2, z: i * 2 - t * 0.15, yaw: 1 + t * 0.01 }),
      );
    send(snap(0, crowd(0)));
    let total = 0;
    for (let t = 1; t <= 20; t++) total += send(snap(t, crowd(t))).bytes;
    const oldSize = 1 + 4 + 2 + 26 + 2 + 30 * 20;
    expect(total / 20).toBeLessThan(oldSize / 2);
  });

  it('refuses a change for an entity the client never had', () => {
    const encoder = new SnapshotEncoder();
    encodeServerMessage(snap(1, [ent(2)]), encoder); // the client never sees this one
    const bytes = encodeServerMessage(snap(2, [ent(2, { hp: 50 })]), encoder);
    expect(() => decodeServerMessage(bytes, new SnapshotDecoder())).toThrow(CodecError);
  });

  it('refuses oversized snapshots', () => {
    const encoder = new SnapshotEncoder();
    const many = Array.from({ length: 256 }, (_, i) => ent(i + 1));
    expect(() => encodeServerMessage(snap(1, many), encoder)).toThrow(CodecError);
  });

  it('server and client baselines stay identical over a long random walk', () => {
    const { send } = link();
    const rng = new SeededRng('walk');
    const truth = new Map<number, EntityState>();
    for (let tick = 1; tick <= 400; tick++) {
      const changed: EntityState[] = [];
      for (let id = 1; id <= 12; id++) {
        const prev = truth.get(id) ?? ent(id, { x: rng.int(-300, 300), z: rng.int(-300, 300) });
        const jump = rng.bool(0.02);
        const next = ent(id, {
          x: jump ? rng.int(-300, 300) : prev.x + (rng.next() - 0.5) * 0.8,
          z: jump ? rng.int(-300, 300) : prev.z + (rng.next() - 0.5) * 0.8,
          yaw: rng.next() * 6.28,
          pitch: (rng.next() - 0.5) * 2,
          hp: rng.int(0, 100),
          flags: rng.bool(0.1) ? Flag.Alive : Flag.Alive | Flag.OnGround | Flag.Crouching,
        });
        truth.set(id, next);
        if (rng.bool(0.7)) changed.push(next);
      }
      const out = send(snap(tick, changed)).out;
      for (const e of out.entities) {
        const t = truth.get(e.id) as EntityState;
        expect(Math.abs(e.x - t.x)).toBeLessThanOrEqual(POSITION_UNIT / 2 + 1e-9);
        expect(Math.abs(e.z - t.z)).toBeLessThanOrEqual(POSITION_UNIT / 2 + 1e-9);
        expect(e.hp).toBe(t.hp);
        expect(e.flags).toBe(t.flags);
      }
    }
  });
});

describe('vehicles in snapshots', () => {
  const car = (over: Partial<VehicleWire> = {}): VehicleWire => ({
    id: 7,
    kind: 'sports',
    variant: 3,
    x: 12.34,
    y: 0,
    z: -56.78,
    vy: 0,
    yaw: 1.2345,
    steer: -0.31,
    speed: 17.25,
    driver: 4,
    slide: 0,
    hp: 100,
    flags: 0,
    ...over,
  });
  const roundTrip = (enc: SnapshotEncoder, dec: SnapshotDecoder, m: SnapshotMessage) => {
    const bytes = enc.encode(m, 0x81);
    return dec.decode(new Reader(bytes.subarray(1)));
  };

  it('sends a car in full the first time, close to its true state', () => {
    const out = roundTrip(new SnapshotEncoder(), new SnapshotDecoder(), snap(1, [], [], [car()]));
    const got = out.vehicles[0];
    expect(got).toMatchObject({ id: 7, kind: 'sports', variant: 3, driver: 4 });
    expect(got?.x).toBeCloseTo(12.34, 1);
    expect(got?.z).toBeCloseTo(-56.78, 1);
    expect(got?.yaw).toBeCloseTo(1.2345, 3);
    expect(got?.steer).toBeCloseTo(-0.31, 2);
    expect(got?.speed).toBeCloseTo(17.25, 2);
  });

  it('sends nothing for a car that has not changed, and again when it moves or is removed', () => {
    const enc = new SnapshotEncoder();
    const dec = new SnapshotDecoder();
    roundTrip(enc, dec, snap(1, [], [], [car()]));
    expect(roundTrip(enc, dec, snap(2, [], [], [car()])).vehicles).toEqual([]);
    expect(roundTrip(enc, dec, snap(3, [], [], [car({ x: 13 })])).vehicles).toHaveLength(1);
    const gone = roundTrip(enc, dec, snap(4, [], [], [], [7]));
    expect(gone.vehiclesRemoved).toEqual([7]);
    // Back in range: full again.
    expect(roundTrip(enc, dec, snap(5, [], [], [car({ x: 13 })])).vehicles).toHaveLength(1);
  });

  it('costs 17 bytes for a new car, a little more only while it slides or carries people', () => {
    const size = (cars: VehicleWire[]) =>
      new SnapshotEncoder().encode(snap(1, [], [], cars), 0x81).length;
    const empty = size([]);
    expect(size([car()]) - empty).toBe(17);
    expect(size([car({ slide: 3 })]) - empty).toBe(19);
    expect(size([car({ passengers: [0, 0, 0] })]) - empty).toBe(17);
    expect(size([car({ passengers: [9, 0, 12] })]) - empty).toBe(23);
  });

  it('costs 5 bytes for a car that only rolled on', () => {
    const enc = new SnapshotEncoder();
    const size = (cars: VehicleWire[]) => enc.encode(snap(1, [], [], cars), 0x81).length;
    size([car()]);
    const empty = size([]);
    expect(size([car({ x: 13 })]) - empty).toBe(2 + 1 + 2); // id, mask, dx dz
  });

  it('refuses a change for a car the client never had', () => {
    const enc = new SnapshotEncoder();
    enc.encode(snap(1, [], [], [car()]), 0x81);
    const change = enc.encode(snap(2, [], [], [car({ x: 13 })]), 0x81);
    expect(() => new SnapshotDecoder().decode(new Reader(change.subarray(1)))).toThrow(CodecError);
  });

  it('keeps both sides the same over a long drive with every kind of change', () => {
    const enc = new SnapshotEncoder();
    const dec = new SnapshotDecoder();
    const rng = new SeededRng('cars');
    let now = car();
    for (let tick = 1; tick < 2000; tick++) {
      now = {
        ...now,
        // Small steps mostly, a leap now and then (a car put back at its parking spot).
        x: rng.bool(0.02) ? rng.next() * 600 - 300 : now.x + rng.next() - 0.5,
        z: now.z + rng.next() - 0.5,
        ...(rng.bool(0.3) ? { yaw: rng.next() * 6, steer: rng.next() - 0.5 } : {}),
        ...(rng.bool(0.3) ? { speed: rng.next() * 40 - 10 } : {}),
        ...(rng.bool(0.1) ? { slide: rng.bool(0.5) ? rng.next() * 6 : 0 } : {}),
        ...(rng.bool(0.1) ? { y: rng.bool(0.5) ? rng.next() * 3 : 0, vy: 0 } : {}),
        ...(rng.bool(0.05) ? { hp: rng.int(0, 100), flags: rng.int(0, 31) } : {}),
        ...(rng.bool(0.05) ? { driver: rng.int(0, 200) } : {}),
        ...(rng.bool(0.05) ? { passengers: [rng.int(0, 1) * 9, 0, 0] } : {}),
      };
      const [got] = roundTrip(enc, dec, snap(tick, [], [], [now])).vehicles;
      // A client that has just arrived gets everything in full: the other must know the same.
      const [fresh] = roundTrip(
        new SnapshotEncoder(),
        new SnapshotDecoder(),
        snap(tick, [], [], [now]),
      ).vehicles;
      if (got) expect(got).toEqual(fresh);
    }
  });

  it('carries sliding, health, flags and who sits where', () => {
    const sent = car({ slide: -4.2, hp: 37, flags: 5, passengers: [9, 0, 12] });
    const got = roundTrip(new SnapshotEncoder(), new SnapshotDecoder(), snap(1, [], [], [sent]))
      .vehicles[0];
    expect(got).toMatchObject({ hp: 37, flags: 5, passengers: [9, 0, 12] });
    expect(got?.slide).toBeCloseTo(-4.2, 2);
  });

  it('quantises a car state to exactly what the wire carries (so prediction replays match)', () => {
    const state = {
      x: 12.3456,
      y: 3.217,
      z: -7.891,
      vy: -4.321,
      yaw: 2.3456,
      steer: 0.123,
      speed: 9.8765,
      slide: 1.2345,
    };
    quantiseVehicleState(state);
    const sent = roundTrip(
      new SnapshotEncoder(),
      new SnapshotDecoder(),
      snap(1, [], [], [car(state)]),
    ).vehicles[0];
    expect(sent?.x).toBe(state.x);
    expect(sent?.y).toBe(state.y);
    expect(sent?.vy).toBe(state.vy);
    expect(sent?.z).toBe(state.z);
    expect(sent?.yaw).toBe(state.yaw);
    expect(sent?.steer).toBe(state.steer);
    expect(sent?.speed).toBe(state.speed);
  });
});
