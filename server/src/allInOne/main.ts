import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installGracefulShutdown } from '../lifecycle/GracefulShutdown';
import { installCrashLogging, log } from '../log';
import { openDatabase } from '../db/database';
import { importSqlite } from '../pg/importSqlite';
import { openPostgres } from '../pg/openPostgres';
import { PgDatabase } from '../pg/PgDatabase';
import { loadStaticSite } from '../web/StaticSite';
import { findPgBin, startLocalPostgres, type LocalPostgres } from './LocalPostgres';
import { createOneAddressProxy } from './OneAddressProxy';

// The image started with no argument (Phase 38.9): the whole game in one container on one port,
// for platforms that run one image with no settings, database or ingress. State lives in DATA_DIR
// (/data), PostgreSQL's files included: without a persistent disk there, a restart starts from an
// empty game. With DATABASE_URL set, that database is used and none is started here.
installCrashLogging();

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const port = Number(process.env.PORT ?? 8080);
const dataDir = process.env.DATA_DIR ?? '/data';
const gamePort = Number(process.env.ALL_IN_ONE_GAME_PORT ?? 18080);
const adminPort = Number(process.env.ALL_IN_ONE_ADMIN_PORT ?? 18081);
mkdirSync(dataDir, { recursive: true });

/** Secrets the parts share: from the environment, else made once and kept in DATA_DIR. */
function secrets(): Record<'TICKET_SECRET' | 'COOKIE_SECRET' | 'INTERNAL_SECRET', string> {
  const file = join(dataDir, 'secrets.json');
  const kept = existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>)
    : {};
  const names = ['TICKET_SECRET', 'COOKIE_SECRET', 'INTERNAL_SECRET'] as const;
  const out = Object.fromEntries(
    names.map((n) => [n, process.env[n] ?? kept[n] ?? randomBytes(32).toString('hex')]),
  ) as Record<(typeof names)[number], string>;
  writeFileSync(file, JSON.stringify(out), { mode: 0o600 });
  return out;
}

let postgres: LocalPostgres | undefined;
if (!process.env.DATABASE_URL) {
  const bin = findPgBin();
  if (!bin) throw new Error('PostgreSQL programs not found: set PG_BIN or DATABASE_URL');
  postgres = await startLocalPostgres({
    bin,
    dataDir: join(dataDir, 'pg'),
    socketDir: join(tmpdir(), 'heist-pg'),
  });
}
const databaseUrl = process.env.DATABASE_URL ?? (postgres as LocalPostgres).url;

// Versions before Phase 49 kept accounts, questions and settings in a SQLite file here. It is
// copied into the new database once, before anything else writes to it, then renamed.
const oldFile = join(dataDir, 'heist.db');
if (postgres && existsSync(oldFile)) {
  const pg = await openPostgres(databaseUrl, 1);
  try {
    const counts = await importSqlite(openDatabase({ path: oldFile, readOnly: true }), pg);
    log.info('copied the old SQLite database into PostgreSQL', { counts });
    renameSync(oldFile, `${oldFile}.imported`);
  } catch (err) {
    log.error('could not copy the old SQLite database; it is left in place', { err });
  } finally {
    await pg.close();
  }
}

/** True while the database has no staff accounts yet (first start, or a wiped disk). */
async function noAccountsYet(): Promise<boolean> {
  const db = PgDatabase.open({ url: databaseUrl, max: 1 });
  try {
    return (await db.query('SELECT 1 FROM users LIMIT 1')).length === 0;
  } catch {
    return true; // no users table yet
  } finally {
    await db.close();
  }
}

const shared: NodeJS.ProcessEnv = {
  ...process.env,
  NODE_ENV: process.env.NODE_ENV ?? 'production',
  DATABASE_URL: databaseUrl,
  TRUST_PROXY: '1',
  MATCH_WORKERS: process.env.MATCH_WORKERS ?? '0',
  ...secrets(),
};
shared.ADMIN_EMAIL ??= 'admin@heist.local';

/** The admin whose password hash is built into the image (`npm run admin:password`), if any. */
function ownerInImage(): NodeJS.ProcessEnv | undefined {
  const file = fileURLToPath(new URL('./first-admin.json', import.meta.url));
  if (process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD_HASH || !existsSync(file))
    return undefined;
  const owner = JSON.parse(readFileSync(file, 'utf8')) as { email: string; passwordHash: string };
  return { ADMIN_EMAIL: owner.email, ADMIN_PASSWORD_HASH: owner.passwordHash };
}
const owner = ownerInImage();

// The first admin: the environment's or the image's, else made up and shown once below.
const firstAdmin =
  !owner && !process.env.ADMIN_PASSWORD_HASH && (await noAccountsYet())
    ? {
        email: process.env.ADMIN_EMAIL ?? 'admin@heist.local',
        password: process.env.ADMIN_PASSWORD ?? randomBytes(18).toString('base64url'),
      }
    : undefined;

const children: ChildProcess[] = [];
let stopping = false;

function run(name: string, script: string, env: NodeJS.ProcessEnv): ChildProcess {
  const child = spawn(process.execPath, ['--import', 'tsx', join(repo, script)], {
    cwd: repo,
    env: { ...env, SERVICE_NAME: name },
    stdio: 'inherit',
  });
  children.push(child);
  return child;
}

// Questions and datasets first, so the game starts with content (existing rows are kept).
// The seed records an admin as the importer, so on a first start it creates that account.
const adminEnv = firstAdmin
  ? { ADMIN_EMAIL: firstAdmin.email, ADMIN_PASSWORD: firstAdmin.password }
  : (owner ?? {});
const seeded = await new Promise<number>((resolve) =>
  run('seed', 'admin/src/cli/seed.ts', { ...shared, ...adminEnv }).on('exit', (code) =>
    resolve(code ?? 1),
  ),
);
children.length = 0;
if (seeded !== 0) log.error('seeding failed; starting anyway', { code: seeded });

const parts = [
  run('game', 'server/src/main.ts', { ...shared, PORT: String(gamePort) }),
  run('admin', 'admin/src/main.ts', {
    ...shared,
    PORT: String(adminPort),
    GAME_ORIGINS: process.env.GAME_ORIGINS ?? 'self',
    GAME_SERVER_URL: `http://127.0.0.1:${gamePort}`,
    ...adminEnv,
  }),
];
for (const child of parts) {
  child.on('exit', (code, signal) => {
    if (stopping) return;
    log.error('a part of the game stopped; stopping the container', { code, signal });
    void shutdown.shutdown('part exited').finally(() => process.exit(1));
  });
}

const answers = async (p: number) => {
  try {
    return (await fetch(`http://127.0.0.1:${p}/health`)).ok;
  } catch {
    return false;
  }
};
const site = await loadStaticSite(
  process.env.WEB_ROOT ?? fileURLToPath(new URL('../../../client/dist', import.meta.url)),
);
const server = createOneAddressProxy({
  ports: { game: gamePort, admin: adminPort },
  web: (req, res) => site.handle(req, res),
  health: async () => (await Promise.all([answers(gamePort), answers(adminPort)])).every(Boolean),
});
server.listen(port, () => {
  log.info('all-in-one listening', { port, dataDir });
  if (owner) log.info('admin account comes from the image', { email: owner.ADMIN_EMAIL });
  if (firstAdmin && !process.env.ADMIN_PASSWORD) {
    // Shown once, on the start that creates the account; it is not stored anywhere.
    console.log(
      [
        '',
        '================================================================',
        '  First admin account (shown only on this start)',
        `  sign in at  https://<your address>/admin`,
        `  email       ${firstAdmin.email}`,
        `  password    ${firstAdmin.password}`,
        '  Then add your own admin on the Users page, and paste the Google',
        '  sign-in client on Settings → Google sign-in for students.',
        '================================================================',
        '',
      ].join('\n'),
    );
  }
});

const exited = (child: ChildProcess) =>
  new Promise<void>((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', () => resolve());
    child.kill('SIGTERM');
  });
const shutdown = installGracefulShutdown(
  () => [
    {
      name: 'http',
      run: () =>
        new Promise<void>((resolve) => {
          stopping = true;
          server.close(() => resolve());
          server.closeAllConnections();
        }),
    },
    { name: 'parts', run: async () => void (await Promise.all(parts.map(exited))) },
    // Last, once nothing uses it any more.
    { name: 'postgres', run: async () => postgres?.stop() },
  ],
  { log },
);
