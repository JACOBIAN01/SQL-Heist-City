import { installCrashLogging, log } from '@heist/server/log';
import { assertSecrets } from '@heist/server/config/secrets';
import { installGracefulShutdown } from '@heist/server/lifecycle/GracefulShutdown';
import { rateLimitsFrom } from '@heist/shared';
import { fileURLToPath } from 'node:url';
import { applyOwnerAccount } from './auth/OwnerAccount';
import { openStores } from './openStores';
import { createRemoteJWKSet } from 'jose';
import { buildAdmin } from './composition';

installCrashLogging();

// Entry point: reads the environment, then delegates wiring to buildAdmin().
const port = Number(process.env.PORT ?? 8081);
const dbPath = process.env.DB_PATH ?? fileURLToPath(new URL('../../data/dev.db', import.meta.url));
const logger = {
  error: (message: string, meta?: Record<string, unknown>) => log.error(message, meta),
};

const opened = await openStores(dbPath);

// Google sign-in for players (docs/identity.md): GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or a
// client an admin saves on the settings page when the server cannot be given settings.
const production = process.env.NODE_ENV === 'production';
// Player sign-in is optional, so its secrets are checked only when set.
assertSecrets(process.env, {
  required: [],
  optional: ['TICKET_SECRET', 'COOKIE_SECRET', 'INTERNAL_SECRET'],
});
const ticketSecret = process.env.TICKET_SECRET ?? (production ? undefined : 'dev-ticket-secret');
const google = {
  keys: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
  ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? {
        fromEnvironment: {
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        },
      }
    : {}),
  ...(process.env.GOOGLE_REDIRECT_URI ? { redirectUri: process.env.GOOGLE_REDIRECT_URI } : {}),
};
const devLogin = process.env.DEV_LOGIN === '1' && !production;
const playerAuth = ticketSecret
  ? {
      devLogin,
      ticketSecret,
      cookieSecret: process.env.COOKIE_SECRET ?? ticketSecret,
      gameOrigins: (process.env.GAME_ORIGINS ?? 'http://localhost:5173')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
      allowedDomains: (process.env.ALLOWED_EMAIL_DOMAINS ?? '')
        .split(',')
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean),
    }
  : undefined;
if (production && !ticketSecret) log.warn('TICKET_SECRET is not set: player sign-in is off');
const admin = buildAdmin(
  opened.stores,
  {
    secureCookies: process.env.NODE_ENV === 'production',
    rateLimits: rateLimitsFrom(process.env.RATE_LIMITS),
    trustProxy: process.env.TRUST_PROXY === '1',
    sessionTtlMs: 12 * 60 * 60 * 1000,
    uiDistDir: fileURLToPath(new URL('../ui/dist', import.meta.url)),
    google,
    ...(playerAuth ? { playerAuth } : {}),
    ...(process.env.INTERNAL_SECRET
      ? {
          gameServer: {
            url: process.env.GAME_SERVER_URL ?? 'http://localhost:8080',
            secret: process.env.INTERNAL_SECRET,
          },
        }
      : {}),
  },
  logger,
);

if (await applyOwnerAccount(admin.auth, opened.stores.settings, process.env))
  log.info('admin account set from ADMIN_PASSWORD_HASH');
const created = await admin.auth.ensureInitialAdmin(
  process.env.ADMIN_EMAIL,
  process.env.ADMIN_PASSWORD,
);
if (created) log.info('created initial admin');
if ((await admin.auth.listUsers()).length === 0) {
  console.warn(
    'No admin accounts exist yet, so nobody can log in.\n' +
      "  Create one:  npm run user:create -w @heist/admin -- --email you@school.test --password '…'\n" +
      '  or restart with ADMIN_EMAIL and ADMIN_PASSWORD set.',
  );
}

// Student data is deleted when its time is up (docs/privacy.md).
admin.retention.start(undefined, (err) => log.error('privacy clean-up failed', { err }));
const httpServer = admin.app.listen(port, () => {
  log.info('admin listening', { port, db: opened.label });
});

installGracefulShutdown(
  () => [
    { name: 'retention', run: () => admin.retention.stop() },
    {
      name: 'http',
      run: () =>
        new Promise<void>((resolve) => {
          httpServer.close(() => resolve());
          httpServer.closeIdleConnections();
        }),
    },
    { name: 'audit and sandboxes', run: () => admin.close() },
    { name: 'database', run: () => opened.close() },
  ],
  { log },
);
