import { databaseUrlFrom, openPostgres } from '@heist/server/pg/openPostgres';
import { pgStores, type AdminStores } from './stores';

export interface OpenedStores {
  readonly stores: AdminStores;
  /** Where the data lives, for the start-up log (never the password). */
  readonly label: string;
  close(): Promise<void>;
}

/** The admin's stores on PostgreSQL (DATABASE_URL, or the development cluster). */
export async function openStores(): Promise<OpenedStores> {
  const url = databaseUrlFrom(process.env);
  const db = await openPostgres(url);
  return { stores: pgStores(db), label: `postgres ${new URL(url).host}`, close: () => db.close() };
}
