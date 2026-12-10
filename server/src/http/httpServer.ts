import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { setSecurityHeaders } from './securityHeaders';
import { PROTOCOL_VERSION } from '@heist/shared';
import {
  CLIENT_ERROR_PATH,
  clientErrorSchema,
  rateLimitsFrom,
  scrubClientError,
  type ClientError,
} from '@heist/shared';
import { clientAddress } from '../net/clientAddress';
import { KeyedLimiter } from '../net/KeyedLimiter';
import { OriginPolicy } from '../net/OriginPolicy';

export const INTERNAL_SECRET_HEADER = 'x-internal-secret';

export interface HttpServerDeps {
  /** Injected so tests can control uptime without waiting. */
  now: () => number;
  startedAt: number;
  /** Shared secret for /internal/* (admin → game). Unset = internal routes disabled. */
  internalSecret?: string;
  /** Source for `GET /lobby`: which matches exist and where to connect. Absent = route disabled. */
  lobby?: () => unknown;
  /** Source of numbers for `GET /metrics` (tick time, players, bandwidth). Absent = route disabled. */
  metrics?: () => unknown;
  /** The same numbers as Prometheus text, for `GET /metrics/prometheus`. Absent = route disabled. */
  prometheus?: () => string;
  /**
   * Require the internal secret (header `x-internal-secret`, or `Authorization: Bearer …`) for the
   * metrics routes: in production they are for the operator's monitoring, not for players.
   */
  protectMetrics?: boolean;
  /** Receives each error report from a browser (Phase 20.5). Absent = the route is disabled. */
  onClientError?: (error: ClientError) => void;
  /** Class rooms: `GET /class/:id` (public status) and `POST /internal/class/:id` (the admin's live controls). */
  classRooms?: {
    status(classId: number): unknown;
    handle(classId: number, body: unknown): Promise<unknown>;
  };
  /** Called on POST /internal/reload, e.g. to drop question/settings caches. */
  onReload?: () => void | Promise<void>;
  /** Which pages may read the lobby and class status (default: from the environment). */
  origins?: OriginPolicy;
  /** Requests per client address (default: from RATE_LIMITS). */
  limiter?: KeyedLimiter;
}

// SOLID: D (Dependency Inversion) — Why: the server takes its clock and
// reload hook from the caller, so the composition root (main.ts) decides
// what "reload" means and tests stay deterministic.
export function createHttpServer(deps: HttpServerDeps): Server {
  const origins = deps.origins ?? OriginPolicy.fromEnv(process.env);
  /**
   * The public reads (lobby, class status) answer the game's own pages only: another site gets
   * 403, and an allowed one gets its origin back (never `*`).
   */
  const crossOrigin = (req: IncomingMessage, res: ServerResponse): boolean => {
    const origin = req.headers.origin;
    if (!origins.allows(origin, req.headers.host)) {
      sendJson(res, 403, { error: { code: 'origin', message: 'Not from the game' } });
      return false;
    }
    if (origin) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'Origin');
    }
    return true;
  };
  const limits = rateLimitsFrom(process.env.RATE_LIMITS);
  const limiter = deps.limiter ?? new KeyedLimiter(limits.gameHttpPerIp);
  const errorLimiter = new KeyedLimiter(limits.clientErrorsPerIp);
  return createServer((req: IncomingMessage, res: ServerResponse) => {
    setSecurityHeaders(res);
    if (!limiter.take(clientAddress(req))) {
      res.setHeader('retry-after', '5');
      sendJson(res, 429, { error: { code: 'rate_limited', message: 'Too many requests' } });
      return;
    }
    if (req.method === 'GET' && req.url === '/health') {
      sendJson(res, 200, {
        status: 'ok',
        protocolVersion: PROTOCOL_VERSION,
        uptimeMs: deps.now() - deps.startedAt,
      });
      return;
    }
    if (req.method === 'GET' && req.url === '/lobby' && deps.lobby) {
      // The game page may be served from another origin (the Vite dev server, a CDN).
      if (crossOrigin(req, res)) sendJson(res, 200, deps.lobby());
      return;
    }
    const isMetrics = req.url === '/metrics' || req.url === '/metrics/prometheus';
    if (req.method === 'GET' && isMetrics && deps.protectMetrics && deps.internalSecret) {
      const bearer = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''))?.[1];
      if (!secretMatches(req.headers[INTERNAL_SECRET_HEADER] ?? bearer, deps.internalSecret)) {
        sendJson(res, 403, { error: { code: 'forbidden', message: 'Metrics are private' } });
        return;
      }
    }
    if (req.method === 'GET' && req.url === '/metrics' && deps.metrics) {
      sendJson(res, 200, deps.metrics());
      return;
    }
    if (req.method === 'GET' && req.url === '/metrics/prometheus' && deps.prometheus) {
      res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' });
      res.end(deps.prometheus());
      return;
    }
    if (req.method === 'POST' && req.url === '/internal/reload' && deps.internalSecret) {
      if (!secretMatches(req.headers[INTERNAL_SECRET_HEADER], deps.internalSecret)) {
        sendJson(res, 403, { error: { code: 'forbidden', message: 'Bad internal secret' } });
        return;
      }
      void Promise.resolve(deps.onReload?.()).then(
        () => res.writeHead(204).end(),
        () => sendJson(res, 500, { error: { code: 'reload_failed', message: 'Reload failed' } }),
      );
      return;
    }
    const publicRoom = /^\/class\/(\d{1,9})$/.exec(req.url ?? '');
    if (req.method === 'GET' && publicRoom && deps.classRooms) {
      if (crossOrigin(req, res)) sendJson(res, 200, deps.classRooms.status(Number(publicRoom[1])));
      return;
    }
    const control = /^\/internal\/class\/(\d{1,9})$/.exec(req.url ?? '');
    if (req.method === 'POST' && control && deps.classRooms && deps.internalSecret) {
      if (!secretMatches(req.headers[INTERNAL_SECRET_HEADER], deps.internalSecret)) {
        sendJson(res, 403, { error: { code: 'forbidden', message: 'Bad internal secret' } });
        return;
      }
      const rooms = deps.classRooms;
      void readBody(req).then(
        (body) =>
          rooms.handle(Number(control[1]), body).then(
            (result) => sendJson(res, 200, result),
            () => sendJson(res, 500, { error: { code: 'failed', message: 'Class room error' } }),
          ),
        () => sendJson(res, 400, { error: { code: 'bad_body', message: 'Bad request body' } }),
      );
      return;
    }
    if (req.method === 'POST' && req.url === CLIENT_ERROR_PATH && deps.onClientError) {
      if (!crossOrigin(req, res)) return;
      if (!errorLimiter.take(clientAddress(req))) {
        res.writeHead(429).end();
        return;
      }
      const report = deps.onClientError;
      void readBody(req).then(
        (body) => {
          const parsed = clientErrorSchema.safeParse(body);
          if (!parsed.success) {
            sendJson(res, 400, { error: { code: 'bad_report', message: 'Not an error report' } });
            return;
          }
          report(scrubClientError(parsed.data));
          res.writeHead(204).end();
        },
        () => {
          res.setHeader('connection', 'close');
          sendJson(res, 400, { error: { code: 'bad_body', message: 'Bad request body' } });
        },
      );
      return;
    }
    if (
      req.method === 'OPTIONS' &&
      (publicRoom || req.url === '/lobby' || req.url === CLIENT_ERROR_PATH)
    ) {
      if (crossOrigin(req, res)) res.writeHead(204).end();
      return;
    }
    sendJson(res, 404, { error: { code: 'not_found', message: 'Not found' } });
  });
}

function secretMatches(given: string | string[] | undefined, expected: string): boolean {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** A small JSON body (internal calls only); anything bigger is refused. */
function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let text = '';
    let tooLarge = false;
    req.on('data', (chunk: Buffer) => {
      if (tooLarge) return;
      text += chunk.toString('utf8');
      if (text.length > 4096) {
        tooLarge = true;
        text = '';
        // Answer first (the caller does), then drop the connection: destroying it now would
        // leave the sender with a reset instead of a reason.
        reject(new Error('too large'));
      }
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}
