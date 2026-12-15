import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { PgDatabase } from '../pg/PgDatabase';
import { findPgBin, startLocalPostgres } from './LocalPostgres';

// The repository's own finder also knows the Mac install folders.
const devScript = new URL('../../../scripts/pg-dev.mjs', import.meta.url).href;
const { findPgBin: findDevBin } = (await import(devScript)) as { findPgBin(): string | undefined };
const bin = findPgBin() ?? findDevBin();
const dir = mkdtempSync(join(tmpdir(), 'heist-local-pg-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(!bin)('the one container’s own PostgreSQL', () => {
  it('is made on the first start, keeps its data across a restart and stops cleanly', async () => {
    const options = { bin: bin as string, dataDir: join(dir, 'pg'), socketDir: join(dir, 's') };
    const first = await startLocalPostgres(options);
    const db = PgDatabase.open({ url: first.url, max: 1 });
    await db.query('CREATE TABLE kept (n int)');
    await db.query('INSERT INTO kept VALUES (7)');
    await db.close();
    await first.stop();

    const second = await startLocalPostgres(options);
    const again = PgDatabase.open({ url: second.url, max: 1 });
    expect(await again.query('SELECT n FROM kept')).toEqual([{ n: 7 }]);
    await again.close();
    await second.stop();
  }, 60_000);
});
