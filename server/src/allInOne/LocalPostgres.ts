import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { log } from '../log';
import { PgDatabase } from '../pg/PgDatabase';
import { waitForDatabase } from '../pg/waitForDatabase';

export interface LocalPostgres {
  /** Where the parts connect: a socket only, so nothing outside the container can reach it. */
  readonly url: string;
  /** Stops it cleanly (a fast shutdown: open connections are closed, nothing is lost). */
  stop(): Promise<void>;
}

/** PostgreSQL's programs: PG_BIN, else the newest under /usr/lib/postgresql (the image's). */
export function findPgBin(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.PG_BIN) return env.PG_BIN;
  const base = '/usr/lib/postgresql';
  if (!existsSync(base)) return undefined;
  const versions = readdirSync(base).sort((a, b) => Number(b) - Number(a));
  return versions.map((v) => join(base, v, 'bin')).find((dir) => existsSync(join(dir, 'postgres')));
}

/**
 * The one container's own database (Phase 49): a PostgreSQL cluster kept in `dataDir`, made on
 * the first start, run as a child of this process and reached through a socket in `socketDir`.
 */
export async function startLocalPostgres(options: {
  bin: string;
  dataDir: string;
  socketDir: string;
}): Promise<LocalPostgres> {
  const { bin, dataDir, socketDir } = options;
  if (!existsSync(join(dataDir, 'PG_VERSION'))) {
    log.info('creating the database', { dataDir });
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    execFileSync(
      join(bin, 'initdb'),
      ['-D', dataDir, '-U', 'heist', '--auth=trust', '-E', 'UTF8', '--no-instructions'],
      { stdio: ['ignore', 'ignore', 'inherit'] },
    );
  }
  // Only this container ever runs this cluster, and nothing has started it yet: a lock file left
  // by a container that was killed names a process id another program may now have.
  rmSync(join(dataDir, 'postmaster.pid'), { force: true });
  mkdirSync(socketDir, { recursive: true, mode: 0o700 });
  const child: ChildProcess = spawn(
    join(bin, 'postgres'),
    ['-D', dataDir, '-c', 'listen_addresses=', '-c', `unix_socket_directories=${socketDir}`],
    { stdio: ['ignore', 'inherit', 'inherit'] },
  );
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));

  const at = (db: string) => `postgres://heist@/${db}?host=${encodeURIComponent(socketDir)}`;
  const admin = PgDatabase.open({ url: at('postgres'), max: 1 });
  try {
    await waitForDatabase(admin, { timeoutMs: 120_000 });
    const found = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'heist'");
    if (found.length === 0) await admin.query('CREATE DATABASE heist');
  } finally {
    await admin.close();
  }
  return {
    url: at('heist'),
    stop: async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGINT');
      await exited;
    },
  };
}
