import {
  CLOSE_JOIN_TIMEOUT,
  CodecError,
  PROTOCOL_VERSION,
  SnapshotDecoder,
  decodeServerMessages,
  encodeClientMessage,
  type GameEvent,
  type InputCommand,
  type JsonClientMessage,
  type JsonServerMessage,
  type ServerMessage,
  type SnapshotMessage,
  type WelcomeMessage,
} from '@heist/shared';
import type { GameTransport } from './GameTransport';

export type ConnectionStatus = 'connecting' | 'joining' | 'playing' | 'closed';

/** Everything the rest of the game wants to hear about. All optional: listen to what you need. */
export interface GameClientListener {
  welcome?(message: WelcomeMessage): void;
  snapshot?(message: SnapshotMessage): void;
  event?(event: GameEvent): void;
  /** A JSON message from the heist layer (SQL task replies, interaction results…). */
  json?(message: JsonServerMessage): void;
  /** `code` is the WebSocket close code; none when the connection failed without one. */
  closed?(reason: string, code?: number): void;
}

export interface GameClientOptions {
  readonly name: string;
  /**
   * A signed game ticket from the account service, fetched for each connection attempt (a ticket is
   * good for one join within a minute). None, or none returned: play unsigned (development only).
   */
  readonly ticket?: () => Promise<string | undefined>;
  readonly now?: () => number;
  readonly pingIntervalMs?: number;
  /** Times to reconnect when the server closed the socket for joining too late (default 3). */
  readonly joinRetries?: number;
  /** Wait before such a reconnect, ms (default 1000). */
  readonly retryDelayMs?: number;
  /** Pings in a row without a word from the server before the connection counts as lost (default 10). */
  readonly silentPings?: number;
}

const RTT_SMOOTHING = 0.2;
/** RFC 6455: a normal close, a protocol error, a connection that broke without a goodbye. */
const CLOSED_NORMALLY = 1000;
const CLOSED_BAD_DATA = 1002;
const CLOSED_BROKEN = 1006;

/**
 * Game-connection client: joins, sends input, measures round-trip time, and
 * fans decoded server messages out to listeners (Observer — Why: prediction,
 * interpolation, HUD and audio each react to snapshots without knowing each other).
 */
export class GameClient {
  status: ConnectionStatus = 'connecting';
  playerId = 0;
  tickRate = 20;
  /** Smoothed round-trip time, ms (0 until the first pong). */
  rttMs = 0;
  private readonly listeners = new Set<GameClientListener>();
  /** Rebuilds absolute player states from the server's change-only snapshots. */
  private readonly snapshots = new SnapshotDecoder();
  private readonly now: () => number;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** The socket of the current attempt; events from an earlier one are ignored. */
  private transport: GameTransport | undefined;
  private ticket = '';
  private fetching = false;
  private retries = 0;
  /** Pings sent since the server was last heard. */
  private silent = 0;

  constructor(
    private readonly openTransport: () => GameTransport,
    private readonly options: GameClientOptions,
  ) {
    this.now = options.now ?? (() => performance.now());
  }

  /**
   * Fetches a ticket, opens the socket and joins as soon as it opens. Call it once the page is ready
   * (its first frame drawn): a page still busy building the city does not even see its socket open,
   * and the server closes a socket that has not joined within 20 s. If that happens anyway (the
   * city kit arrived at the wrong moment), the client tries again with a fresh ticket.
   */
  async connect(): Promise<void> {
    if (this.fetching || this.transport || this.status === 'closed') return;
    this.fetching = true;
    try {
      this.ticket = (await this.options.ticket?.().catch(() => undefined)) ?? '';
    } finally {
      this.fetching = false;
    }
    if (this.isClosed() || this.transport) return; // close() was called while the ticket came
    const transport = this.openTransport();
    this.transport = transport;
    transport.onOpen(() => {
      if (this.transport === transport) this.handleOpen();
    });
    transport.onMessage((bytes) => {
      if (this.transport === transport) this.handleMessage(bytes);
    });
    transport.onClose((reason, code) => {
      if (this.transport === transport) this.handleClose(reason, code);
    });
  }

  subscribe(listener: GameClientListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** A method, not a field read, so the check after the ticket's `await` is not narrowed away. */
  private isClosed(): boolean {
    return this.status === 'closed';
  }

  sendInput(commands: readonly InputCommand[]): void {
    if (this.status !== 'playing' || commands.length === 0) return;
    this.transport?.send(encodeClientMessage({ t: 'input', commands }));
  }

  /** Sends a JSON message (tasks, interactions). Dropped while not connected. */
  sendJson(message: JsonClientMessage): void {
    if (this.status !== 'playing') return;
    this.transport?.send(encodeClientMessage({ t: 'json', text: JSON.stringify(message) }));
  }

  close(): void {
    clearTimeout(this.retryTimer);
    this.transport?.close();
    this.handleClose('left', CLOSED_NORMALLY);
  }

  private handleOpen(): void {
    this.status = 'joining';
    this.transport?.send(
      encodeClientMessage({
        t: 'join',
        protocol: PROTOCOL_VERSION,
        name: this.options.name,
        ticket: this.ticket,
      }),
    );
  }

  private handleMessage(bytes: Uint8Array): void {
    this.silent = 0;
    let messages;
    try {
      // One frame can carry a snapshot plus the shots and kills of that tick.
      messages = decodeServerMessages(bytes, this.snapshots);
    } catch (error) {
      if (!(error instanceof CodecError)) throw error;
      this.transport?.close();
      this.handleClose('bad data from server', CLOSED_BAD_DATA);
      return;
    }
    for (const message of messages) this.dispatch(message);
  }

  private dispatch(message: ServerMessage): void {
    switch (message.t) {
      case 'welcome':
        this.playerId = message.playerId;
        this.tickRate = message.tickRate;
        this.status = 'playing';
        this.startPinging();
        for (const l of this.listeners) l.welcome?.(message);
        break;
      case 'snapshot':
        for (const l of this.listeners) l.snapshot?.(message);
        break;
      case 'event':
        for (const l of this.listeners) l.event?.(message.event);
        break;
      case 'json': {
        let parsed: JsonServerMessage;
        try {
          parsed = JSON.parse(message.text) as JsonServerMessage;
        } catch {
          return; // a garbled message from the server is not worth dropping the game for
        }
        for (const l of this.listeners) l.json?.(parsed);
        break;
      }
      case 'pong': {
        const sample = Math.max(0, this.now() - message.clientTime);
        this.rttMs = this.rttMs === 0 ? sample : this.rttMs + (sample - this.rttMs) * RTT_SMOOTHING;
        break;
      }
    }
  }

  private handleClose(reason: string, code?: number): void {
    if (this.status === 'closed') return;
    clearInterval(this.pingTimer);
    if (
      code === CLOSE_JOIN_TIMEOUT &&
      this.status !== 'playing' &&
      this.retries < (this.options.joinRetries ?? 3)
    ) {
      // The page was too busy to join in time; it is free again now that it sees this close.
      this.retries++;
      this.transport = undefined;
      this.status = 'connecting';
      this.retryTimer = setTimeout(() => void this.connect(), this.options.retryDelayMs ?? 1000);
      return;
    }
    this.status = 'closed';
    for (const l of this.listeners) l.closed?.(reason, code);
  }

  /**
   * Why it counts pings and not time: a network that went away leaves the socket open for minutes,
   * but a page that was asleep or busy has only not listened. It sends one ping when it is back and
   * hears the server at once.
   */
  private startPinging(): void {
    this.silent = 0;
    const send = () => {
      if (this.silent++ >= (this.options.silentPings ?? 10)) {
        this.transport?.close();
        this.handleClose('the server went quiet', CLOSED_BROKEN);
        return;
      }
      this.transport?.send(encodeClientMessage({ t: 'ping', clientTime: this.now() }));
    };
    send();
    this.pingTimer = setInterval(send, this.options.pingIntervalMs ?? 1000);
  }
}
