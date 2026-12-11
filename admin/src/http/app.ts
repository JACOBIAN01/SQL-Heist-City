import { setSecurityHeaders } from '@heist/server/http/securityHeaders';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express, { type Express, type RequestHandler, type Router } from 'express';
import type { KeyedLimiter } from '@heist/server/net/KeyedLimiter';
import { PROTOCOL_VERSION } from '@heist/shared';
import { apiNotFound, errorHandler, type ErrorLogger } from './errors';

export interface AdminAppDeps {
  readonly logger: ErrorLogger;
  /** Runs before every /api route (session, CSRF guard). */
  readonly apiMiddleware?: readonly RequestHandler[];
  /** Routers mounted at the root, outside /api's session and CSRF guard (player sign-in). */
  readonly root?: readonly Router[];
  /** Feature routers mounted under /api (auth, questions, …), built in main.ts. */
  readonly api?: readonly Router[];
  /** Built React UI to serve; skipped when the folder doesn't exist (in dev, Vite serves it). */
  readonly uiDistDir?: string;
  /** Per-address limits (Phase 18.2): every /api call, and the sign-in routes on top. */
  readonly limits?: { readonly api: KeyedLimiter; readonly auth: KeyedLimiter };
  /**
   * Behind our own proxy (ingress, load balancer): take the client's address from the first
   * `X-Forwarded-For` entry, as the game server does with `TRUST_PROXY=1`. Without it every
   * request would come from the proxy and a whole class would share one rate limit.
   */
  readonly trustProxy?: boolean;
}

// SOLID: D (Dependency Inversion) — Why: the app is assembled from injected
// routers and options instead of creating services itself, so tests build it
// with in-memory pieces and main.ts stays the one place that knows the
// environment.
export function createAdminApp(deps: AdminAppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    setSecurityHeaders(res);
    next();
  });
  app.set('trust proxy', deps.trustProxy ? true : 'loopback');
  app.use(express.json({ limit: '5mb' }));
  if (deps.limits) app.use(limitRequests(deps.limits));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'admin', protocolVersion: PROTOCOL_VERSION });
  });

  for (const router of deps.root ?? []) app.use(router);

  const api = express.Router();
  for (const middleware of deps.apiMiddleware ?? []) api.use(middleware);
  for (const router of deps.api ?? []) api.use(router);
  api.use(apiNotFound);
  app.use('/api', api);

  if (deps.uiDistDir && existsSync(deps.uiDistDir)) {
    const dir = deps.uiDistDir;
    // The UI lives under /admin, so it can share one address with the game page.
    app.get('/', (_req, res) => res.redirect(302, '/admin/'));
    app.use('/legal', express.static(join(dir, 'legal')));
    app.use('/admin', express.static(dir));
    // Client-side routes (e.g. /admin/questions/12) all load the SPA.
    app.get(/^\/admin(\/.*)?$/, (_req, res) => res.sendFile(join(dir, 'index.html')));
  }

  app.use(errorHandler(deps.logger));
  return app;
}

/** Sign-in routes: staff login, Google sign-in and tickets, class join. */
const AUTH_PATH = /^\/(api\/)?auth(\/|$)/;

function limitRequests(limits: NonNullable<AdminAppDeps['limits']>): RequestHandler {
  return (req, res, next) => {
    const who = req.ip ?? 'unknown';
    const auth = AUTH_PATH.test(req.path);
    const api = req.path.startsWith('/api/');
    if ((auth && !limits.auth.take(who)) || (api && !limits.api.take(who))) {
      res.setHeader('retry-after', '10');
      res
        .status(429)
        .json({ error: { code: 'rate_limited', message: 'Too many requests. Wait a moment.' } });
      return;
    }
    next();
  };
}
