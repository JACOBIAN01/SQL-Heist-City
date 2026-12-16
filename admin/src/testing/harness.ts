import type { CodeRunner } from '@heist/server/code/CodeRunner';
import { DEFAULT_RATE_LIMITS } from '@heist/shared';
import type { Role } from '@heist/shared';
import { ScryptPasswordHasher } from '../auth/PasswordHasher';
import { InProcessSandboxRunner } from '@heist/server/sql/SandboxRunner';
import type { PgDatabase } from '@heist/server/pg/PgDatabase';
import { freshPg } from '@heist/server/pg/testing';
import type { GameControl } from '../classes/GameControl';
import { buildAdmin, type AdminConfig } from '../composition';
import { pgStores } from '../stores';
import { startTestServer } from './http';

export const TEST_PASSWORD = 'correct-horse-battery';

/** Full admin app on a fresh PostgreSQL schema of its own, with a cheap hasher so tests stay fast. */
export async function startAdmin(
  options: {
    now?: () => number;
    gameServer?: { url: string; secret: string };
    /** A database the test made itself (by default each admin gets a fresh schema). */
    pg?: PgDatabase;
    playerAuth?: AdminConfig['playerAuth'];
    google?: AdminConfig['google'];
    /** Request limits; by default high enough that only the limit tests reach them. */
    rateLimits?: AdminConfig['rateLimits'];
    trustProxy?: boolean;
    gameControl?: GameControl;
    /** Runs coding questions' solutions on save (a fake in tests). */
    codeRunner?: CodeRunner;
  } = {},
) {
  const fresh = options.pg ? undefined : await freshPg();
  const db = options.pg ?? (fresh as { db: PgDatabase }).db;
  const errors: string[] = [];
  const stores = pgStores(db);
  const admin = buildAdmin(
    stores,
    {
      secureCookies: false,
      sessionTtlMs: 60 * 60 * 1000,
      ...(options.gameServer ? { gameServer: options.gameServer } : {}),
      ...(options.playerAuth ? { playerAuth: options.playerAuth } : {}),
      ...(options.google ? { google: options.google } : {}),
      ...(options.trustProxy ? { trustProxy: true } : {}),
      rateLimits: options.rateLimits ?? {
        ...DEFAULT_RATE_LIMITS,
        adminApiPerIp: { burst: 100_000, perMinute: 1_000_000 },
        authPerIp: { burst: 100_000, perMinute: 1_000_000 },
      },
    },
    { error: (m, meta) => errors.push(`${m} ${JSON.stringify(meta)}`) },
    {
      hasher: new ScryptPasswordHasher({ N: 1024, r: 8, p: 1, keylen: 32 }),
      sandbox: new InProcessSandboxRunner(),
      ...(options.now ? { now: options.now } : {}),
      ...(options.gameControl ? { gameControl: options.gameControl } : {}),
      ...(options.codeRunner ? { codeRunner: options.codeRunner } : {}),
    },
  );
  const client = await startTestServer(admin.app);

  async function createUser(email: string, role: Role, password = TEST_PASSWORD) {
    return admin.auth.createUser(email, password, role);
  }

  async function loginAs(email: string, role: Role = 'teacher') {
    await createUser(email, role);
    const res = await client.post('/api/auth/login', { email, password: TEST_PASSWORD });
    if (res.status !== 200) throw new Error(`login failed: ${JSON.stringify(res.body)}`);
  }

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await client.close();
    await admin.close();
    await fresh?.drop();
  };
  return { db, admin, stores, client, errors, createUser, loginAs, close };
}
