import type { Server } from 'node:http';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import {
  CodecError,
  MAX_JSON_BYTES,
  decodeClientMessage,
  encodeServerMessage,
} from '@heist/shared';
import { TokenBucket } from '../net/TokenBucket';
import { upgradeRouterFor } from '../net/UpgradeRouter';
import type { GameAuth } from './GameAuth';
import { CLOSE_SIGN_IN, type Match } from './Match';
import type { Player, PlayerConnection } from './Player';

export interface GameSocketOptions {
  readonly path?: string;
  /** Largest frame accepted. Input batches are ~82 bytes (their decoder rejects anything longer); JSON tasks may be larger. */
  readonly maxPayload?: number;
  /** Messages per second one client may send (input batches + pings). */
  readonly messagesPerSecond?: number;
  /**
   * A client that does not send `join` is dropped once its browser has not answered a ping for this
   * many ms (a dead or idle socket), or after `joinMaxWaitMs` however busy it looks.
   */
  readonly joinTimeoutMs?: number;
  /** The longest a socket may stay open without joining, even while its browser answers pings. */
  readonly joinMaxWaitMs?: number;
  /** Who may join: signed tickets. Without it anyone may, under any name (tests, bots). */
  readonly auth?: GameAuth;
  /**
   * The class room this socket serves. A signed-in player must hold a ticket for exactly this
   * class; a socket with none (open play) refuses class tickets.
   */
  readonly classId?: number;
  /** Unsent bytes allowed to queue for one client before it is dropped as too slow. */
  readonly maxBufferedBytes?: number;
  /** How often a joined client gets a WebSocket protocol ping (its pong keeps it from idling out). */
  readonly heartbeatMs?: number;
  /** Joins, refusals and leaves, so "a student could not get in" can be answered from the logs. */
  readonly log?: (message: string, meta: Record<string, unknown>) => void;
}

export interface GameSocket {
  close(): Promise<void>;
}

const CLOSE_BAD_MESSAGE = 1008;
const CLOSE_TOO_SLOW = 1013;
/** RFC 6455 "Service Restart": the server is going away and will be back. */
const CLOSE_RESTARTING = 1012;

/** Adapter: a `ws` socket seen as the match's `PlayerConnection`. */
function adapt(socket: WebSocket, maxBufferedBytes: number): PlayerConnection {
  return {
    send(bytes) {
      if (socket.readyState !== socket.OPEN) return;
      if (socket.bufferedAmount > maxBufferedBytes) {
        socket.close(CLOSE_TOO_SLOW, 'Connection too slow');
        return;
      }
      socket.send(bytes);
    },
    close: (code, reason) => socket.close(code, reason),
  };
}

/**
 * The game connection: binary frames in, binary frames out. Everything a
 * client sends is untrusted: size-capped, rate-limited, and strictly decoded.
 */
export function attachGameSocket(
  http: Server,
  match: Match,
  options: GameSocketOptions = {},
): GameSocket {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: options.maxPayload ?? MAX_JSON_BYTES + 16,
  });
  upgradeRouterFor(http).route(options.path ?? '/ws/game', wss);

  const serve = serveGameConnection(match, options);
  wss.on('connection', (socket: WebSocket) => serve(socket));

  return {
    // Players are told why (1012, the server is restarting) so the page can say so; one that
    // does not answer the close within a second is cut off.
    close: () =>
      new Promise((resolve) => {
        for (const client of wss.clients) client.close(CLOSE_RESTARTING, 'Server restarting');
        const cutoff = setTimeout(() => {
          for (const client of wss.clients) client.terminate();
        }, 1_000);
        cutoff.unref();
        wss.close(() => {
          clearTimeout(cutoff);
          resolve();
        });
      }),
  };
}

/** What the owner of a connection may want to hear about it. */
export interface ConnectionHooks {
  /** The client joined: it is a player of the match now. */
  onJoined?(player: Player): void;
  /** The socket closed (after the player, if any, left the match). */
  onClosed?(): void;
}

/**
 * One client's conversation with a match: join first, then input, pings and
 * JSON. Shared by the public match and the private tutorial rooms.
 */
export function serveGameConnection(
  match: Match,
  options: GameSocketOptions = {},
): (socket: WebSocket, hooks?: ConnectionHooks) => void {
  const maxBuffered = options.maxBufferedBytes ?? 1_000_000;
  const rate = options.messagesPerSecond ?? 120;
  return (socket, hooks = {}) => {
    const connection = adapt(socket, maxBuffered);
    const bucket = new TokenBucket(rate, rate);
    let playerId: number | undefined;
    // A slow school laptop can be busy building the city (or compiling shaders) for longer than the
    // silent window between its socket opening and its join being sent: the page's main thread is
    // blocked, so even the socket's open event waits. Its browser still answers protocol pings, so
    // the socket is pinged before the join too, and the wait goes on while the pongs come back —
    // up to a hard cap, so a socket that never joins cannot be held open for ever.
    const where = options.classId === undefined ? {} : { classId: options.classId };
    let playerKey: string | undefined;
    const refuse = (code: number, reason: string) => {
      options.log?.('game join refused', { ...where, code, reason });
      socket.close(code, reason);
    };
    const silentMs = options.joinTimeoutMs ?? 20_000;
    const maxWaitMs = options.joinMaxWaitMs ?? 120_000;
    const openedAt = Date.now();
    let answeredAt = openedAt;
    const joinTimer = setInterval(
      () => {
        if (playerId !== undefined) return;
        const now = Date.now();
        if (now - answeredAt > silentMs || now - openedAt > maxWaitMs) {
          clearInterval(joinTimer);
          options.log?.('game socket closed without a join', {
            ...where,
            waitedMs: now - openedAt,
            silentMs: now - answeredAt,
          });
          socket.close(CLOSE_BAD_MESSAGE, 'Join expected');
        } else if (socket.readyState === socket.OPEN) socket.ping();
      },
      Math.max(10, Math.min(options.heartbeatMs ?? 5_000, silentMs / 4)),
    );

    socket.on('message', (data: RawData, isBinary: boolean) => {
      if (!isBinary || !bucket.take()) {
        socket.close(CLOSE_BAD_MESSAGE, 'Bad message');
        return;
      }
      let message;
      try {
        message = decodeClientMessage(toBytes(data));
      } catch (error) {
        if (!(error instanceof CodecError)) throw error;
        socket.close(CLOSE_BAD_MESSAGE, 'Bad message');
        return;
      }

      if (playerId === undefined) {
        if (message.t !== 'join') {
          refuse(CLOSE_BAD_MESSAGE, 'Join first');
          return;
        }
        const verdict = options.auth?.admit(message.ticket) ?? { ok: true as const };
        if (!verdict.ok) {
          refuse(CLOSE_SIGN_IN, verdict.reason);
          return;
        }
        const ticketClass = verdict.identity?.classId ?? 0;
        if (verdict.identity && ticketClass !== (options.classId ?? 0)) {
          refuse(CLOSE_SIGN_IN, 'This ticket is for a different room');
          return;
        }
        // The account decides the name; a typed one is only for play without sign-in.
        const result = match.join(
          message.protocol,
          verdict.identity?.name ?? message.name,
          connection,
          verdict.identity?.playerId,
        );
        if (!result.ok) {
          refuse(result.code, result.reason);
          return;
        }
        playerId = result.player.id;
        playerKey = result.player.key;
        clearInterval(joinTimer);
        options.log?.('player joined', {
          ...where,
          player: playerKey,
          ...(result.player.accountId === undefined ? {} : { account: result.player.accountId }),
          waitedMs: Date.now() - openedAt,
          players: match.humanCount,
        });
        hooks.onJoined?.(result.player);
        return;
      }

      switch (message.t) {
        case 'input':
          match.receiveInput(playerId, message.commands);
          break;
        case 'ping':
          match.touch(playerId);
          connection.send(
            encodeServerMessage({ t: 'pong', clientTime: message.clientTime, tick: match.tick }),
          );
          break;
        case 'json':
          match.receiveJson(playerId, message.text);
          break;
        case 'join':
          socket.close(CLOSE_BAD_MESSAGE, 'Already joined');
          break;
      }
    });

    // Liveness from the browser's network layer, not the page: a protocol ping is answered even
    // while the page's main thread is busy (a slow laptop building the city or compiling shaders
    // can freeze it for longer than the idle timeout), so only a dead connection idles out.
    const heartbeat = setInterval(() => {
      if (playerId !== undefined && socket.readyState === socket.OPEN) socket.ping();
    }, options.heartbeatMs ?? 5_000);
    socket.on('pong', () => {
      answeredAt = Date.now();
      if (playerId !== undefined) match.touch(playerId);
    });

    socket.on('close', (code: number) => {
      clearInterval(heartbeat);
      clearInterval(joinTimer);
      if (playerId !== undefined) {
        match.leave(playerId);
        options.log?.('player left', {
          ...where,
          player: playerKey,
          code,
          players: match.humanCount,
        });
      }
      hooks.onClosed?.();
    });
    socket.on('error', () => socket.terminate());
  };
}

function toBytes(data: RawData): Uint8Array {
  if (Array.isArray(data)) return Buffer.concat(data);
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return data;
}
