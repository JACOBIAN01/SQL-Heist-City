import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOSE_JOIN_TIMEOUT, Flag, PROTOCOL_VERSION, type SnapshotMessage } from '@heist/shared';
import { FakeGameTransport } from '../testing/FakeGameTransport';
import { GameClient } from './GameClient';

let transport: FakeGameTransport;
let clock: number;
let client: GameClient;

const welcome = { t: 'welcome', playerId: 7, tick: 0, tickRate: 20, mapId: 'sandbox' } as const;
const snapshot: SnapshotMessage = {
  t: 'snapshot',
  tick: 1,
  ackSeq: 0,
  self: {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    flags: Flag.Alive,
    hp: 100,
    weapon: 0,
    ammo: 0,
    vehicle: 0,
  },
  entities: [],
  removed: [],
  vehicles: [],
  vehiclesRemoved: [],
};
const command = { seq: 1, moveX: 0, moveY: 127, yaw: 0, pitch: 0, buttons: 0, viewLagMs: 0 };

beforeEach(async () => {
  vi.useFakeTimers();
  clock = 1000;
  transport = new FakeGameTransport();
  client = new GameClient(() => transport, { name: 'Ana', now: () => clock });
  await client.connect();
});
afterEach(() => vi.useRealTimers());

describe('GameClient', () => {
  it('joins when the socket opens and plays after the welcome', () => {
    expect(client.status).toBe('connecting');
    transport.open();
    expect(transport.of('join')).toEqual([
      { t: 'join', protocol: PROTOCOL_VERSION, name: 'Ana', ticket: '' },
    ]);
    expect(client.status).toBe('joining');
    transport.receive(welcome);
    expect(client.status).toBe('playing');
    expect(client.playerId).toBe(7);
    expect(client.tickRate).toBe(20);
  });

  it('sends input only once playing, and ignores empty batches', () => {
    client.sendInput([command]);
    transport.open();
    client.sendInput([command]);
    expect(transport.of('input')).toHaveLength(0);
    transport.receive(welcome);
    client.sendInput([]);
    client.sendInput([command]);
    expect(transport.of('input')).toHaveLength(1);
  });

  it('notifies listeners of snapshots and events, and stops after unsubscribe', () => {
    const snapshots = vi.fn();
    const events = vi.fn();
    const off = client.subscribe({ snapshot: snapshots, event: events });
    transport.open();
    transport.receive(welcome);
    transport.receive(snapshot);
    transport.receive({ t: 'event', event: { e: 'left', id: 3 } });
    expect(snapshots).toHaveBeenCalledOnce();
    expect(events).toHaveBeenCalledWith({ e: 'left', id: 3 });
    off();
    transport.receive(snapshot);
    expect(snapshots).toHaveBeenCalledOnce();
  });

  it('measures round-trip time from pongs and smooths it', () => {
    transport.open();
    transport.receive(welcome);
    const [ping] = transport.of('ping');
    clock += 80;
    transport.receive({ t: 'pong', clientTime: ping?.clientTime ?? 0, tick: 1 });
    expect(client.rttMs).toBe(80);
    clock += 100;
    vi.advanceTimersByTime(1000);
    const second = transport.of('ping')[1];
    clock += 40;
    transport.receive({ t: 'pong', clientTime: second?.clientTime ?? 0, tick: 2 });
    expect(client.rttMs).toBeGreaterThan(40);
    expect(client.rttMs).toBeLessThan(80);
  });

  it('pings every second while playing', () => {
    transport.open();
    transport.receive(welcome);
    vi.advanceTimersByTime(3000);
    expect(transport.of('ping')).toHaveLength(4);
  });

  it('reports closing once and stops pinging', () => {
    const closed = vi.fn();
    client.subscribe({ closed });
    transport.open();
    transport.receive(welcome);
    transport.drop('server full');
    transport.drop('again');
    expect(closed).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledWith('server full', undefined);
    expect(client.status).toBe('closed');
    const pings = transport.of('ping').length;
    vi.advanceTimersByTime(5000);
    expect(transport.of('ping')).toHaveLength(pings);
  });

  it('drops a server that sends garbage', () => {
    const closed = vi.fn();
    client.subscribe({ closed });
    transport.open();
    transport.receiveRaw(new Uint8Array([0x7f]));
    expect(transport.closed).toBe(true);
    expect(closed).toHaveBeenCalledWith('bad data from server', 1002);
  });

  it('notices a server that went quiet on a socket that is still open', () => {
    const closed = vi.fn();
    client.subscribe({ closed });
    transport.open();
    transport.receive(welcome);
    vi.advanceTimersByTime(8000);
    transport.receive(snapshot); // a hiccup, not the end
    vi.advanceTimersByTime(8000);
    expect(client.status).toBe('playing');
    vi.advanceTimersByTime(3000);
    expect(closed).toHaveBeenCalledWith('the server went quiet', 1006);
    expect(transport.closed).toBe(true);
  });
});

describe('GameClient JSON messages', () => {
  const connect = () => {
    transport.open();
    transport.receive(welcome);
  };

  it('sends JSON messages as json frames once playing', () => {
    client.sendJson({ t: 'interact', ref: 1, anchor: 'bank-1:lift:0' });
    expect(transport.of('json')).toEqual([]); // not connected yet: dropped
    connect();
    client.sendJson({ t: 'interact', ref: 2, anchor: 'bank-1:lift:0' });
    expect(transport.of('json').map((m) => JSON.parse(m.text))).toEqual([
      { t: 'interact', ref: 2, anchor: 'bank-1:lift:0' },
    ]);
  });

  it('hands parsed server JSON to listeners and survives garbage', () => {
    connect();
    const seen: unknown[] = [];
    client.subscribe({ json: (m) => seen.push(m) });
    transport.receive({ t: 'json', text: '{"t":"interact_result","ref":1}' });
    transport.receive({ t: 'json', text: '{broken' });
    expect(seen).toEqual([{ t: 'interact_result', ref: 1 }]);
    expect(client.status).toBe('playing');
  });
});

describe('GameClient connecting', () => {
  /** A client whose every attempt gets a new socket and a new ticket. */
  async function fresh(options: { joinRetries?: number } = {}) {
    const sockets: FakeGameTransport[] = [];
    let tickets = 0;
    const c = new GameClient(
      () => {
        const t = new FakeGameTransport();
        sockets.push(t);
        return t;
      },
      { name: 'Ben', ticket: () => Promise.resolve(`ticket-${++tickets}`), ...options },
    );
    const closed = vi.fn();
    c.subscribe({ closed });
    await c.connect();
    return { c, sockets, closed };
  }
  /** Lets the retry timer fire and the next ticket arrive. */
  async function retry() {
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    await Promise.resolve();
  }

  it('opens nothing until connect, then joins with the fetched ticket', async () => {
    const own = new FakeGameTransport();
    let opened = 0;
    const c = new GameClient(
      () => {
        opened++;
        return own;
      },
      { name: 'Ana', ticket: () => Promise.resolve('signed') },
    );
    expect(opened).toBe(0);
    await c.connect();
    await c.connect(); // a second call while connected does nothing
    expect(opened).toBe(1);
    own.open();
    expect(own.of('join')).toEqual([
      { t: 'join', protocol: PROTOCOL_VERSION, name: 'Ana', ticket: 'signed' },
    ]);
  });

  it('tries again with a fresh ticket when the server gave up waiting for the join', async () => {
    const { c, sockets, closed } = await fresh();
    // The page was busy: its socket opened and was closed before it could send the join.
    sockets[0]?.open();
    sockets[0]?.drop('Join expected', CLOSE_JOIN_TIMEOUT);
    expect(c.status).toBe('connecting');
    await retry();
    expect(sockets).toHaveLength(2);
    sockets[1]?.open();
    expect(sockets[1]?.of('join')[0]?.ticket).toBe('ticket-2');
    sockets[1]?.receive(welcome);
    expect(c.status).toBe('playing');
    // The old socket's late events change nothing.
    sockets[0]?.drop('late close', 1006);
    expect(c.status).toBe('playing');
    expect(closed).not.toHaveBeenCalled();
  });

  it('gives up after its retries and says why', async () => {
    const { c, sockets, closed } = await fresh({ joinRetries: 2 });
    for (let i = 0; i < 3; i++) {
      sockets[i]?.drop('Join expected', CLOSE_JOIN_TIMEOUT);
      await retry();
    }
    expect(sockets).toHaveLength(3);
    expect(c.status).toBe('closed');
    expect(closed).toHaveBeenCalledExactlyOnceWith('Join expected', CLOSE_JOIN_TIMEOUT);
  });

  it('does not retry a refusal, or a join timeout once playing', async () => {
    const refused = await fresh();
    refused.sockets[0]?.drop('This round is under way. Join the next one.', 4003);
    await retry();
    expect(refused.sockets).toHaveLength(1);
    expect(refused.closed).toHaveBeenCalledOnce();

    const playing = await fresh();
    playing.sockets[0]?.open();
    playing.sockets[0]?.receive(welcome);
    playing.sockets[0]?.drop('Join expected', CLOSE_JOIN_TIMEOUT);
    await retry();
    expect(playing.sockets).toHaveLength(1);
    expect(playing.c.status).toBe('closed');
  });

  it('close() during the wait before a retry stops it', async () => {
    const { c, sockets, closed } = await fresh();
    sockets[0]?.drop('Join expected', CLOSE_JOIN_TIMEOUT);
    c.close();
    await retry();
    expect(sockets).toHaveLength(1);
    expect(closed).toHaveBeenCalledExactlyOnceWith('left', 1000);
  });
});
