import { log } from '../log';
import { migratePg } from './migrate';
import { PgDatabase } from './PgDatabase';
import { waitForDatabase } from './waitForDatabase';

/**
 * The database to use: DATABASE_URL, or outside production the repository's own development
 * cluster (`node scripts/pg-dev.mjs start`, which `npm run dev:server` and `dev:admin` start).
 */
export function databaseUrlFrom(env: NodeJS.ProcessEnv): string {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (env.NODE_ENV === 'production') throw new Error('DATABASE_URL is required in production');
  return `postgres://heist@127.0.0.1:${env.PG_DEV_PORT ?? 54329}/heist`;
}

/** Connects (waiting for the database to come up) and brings the schema up to date. */
export async function openPostgres(url: string, max?: number): Promise<PgDatabase> {
  const db = PgDatabase.open({ url, ...(max ? { max } : {}) });
  await waitForDatabase(db, {
    onRetry: (attempt, err) => log.warn('waiting for PostgreSQL', { attempt, error: err.message }),
  });
  await migratePg(db);
  return db;
}
