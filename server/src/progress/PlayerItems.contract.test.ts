import { afterAll, describe, expect, it } from 'vitest';
import { migratePg } from '../pg/migrate';
import { pgMigrations } from '../pg/migrations';
import type { PgDatabase } from '../pg/PgDatabase';
import { TEST_DATABASE_URL, freshPg } from '../pg/testing';
import { PgPlayerRepository } from '../players/PlayerRepository';
import { InMemoryPlayerItems, PgPlayerItems, type PlayerItems } from './PlayerItems';

const drops: (() => Promise<void>)[] = [];
afterAll(() => Promise.all(drops.map((d) => d())));

let n = 0;
const newPlayer = async (db: PgDatabase) =>
  (
    await new PgPlayerRepository(db).upsertFromGoogle({
      sub: `s${++n}`,
      email: `s${n}@x.test`,
      name: 'S',
      domain: null,
    })
  ).id;

const impls: [string, () => Promise<{ items: PlayerItems; player: () => Promise<number> }>][] = [
  ['in memory', async () => ({ items: new InMemoryPlayerItems(), player: async () => ++n })],
];
if (TEST_DATABASE_URL)
  impls.push([
    'PostgreSQL',
    async () => {
      const { db, drop } = await freshPg();
      drops.push(drop);
      return { items: new PgPlayerItems(db), player: () => newPlayer(db) };
    },
  ]);

describe.each(impls)('PlayerItems (%s)', (_n, make) => {
  it('keeps what a student wears, and removes only that', async () => {
    const { items, player } = await make();
    const id = await player();
    expect(await items.looks(id)).toEqual({});
    await items.putLooks(id, { outfit: 'outfit-crimson' });
    await items.putLooks(id, { outfit: 'outfit-crimson', mask: 'mask-balaclava' });
    await items.setLevel(id, 'armour', 1);
    expect(await items.looks(id)).toEqual({ outfit: 'outfit-crimson', mask: 'mask-balaclava' });
    await items.removeLooks(id);
    expect(await items.looks(id)).toEqual({});
    expect(await items.levels(id)).toEqual({ armour: 1 });
  });

  it('records a find once, and keeps each student’s finds apart', async () => {
    const { items, player } = await make();
    const a = await player();
    const b = await player();
    expect((await items.found(a)).size).toBe(0);
    expect(await items.addFind(a, 'city:1')).toBe(true);
    expect(await items.addFind(a, 'city:1')).toBe(false);
    await items.addFind(a, 'city:2');
    expect([...(await items.found(a))].sort()).toEqual(['city:1', 'city:2']);
    expect((await items.found(b)).size).toBe(0);
  });

  it('keeps the latest upgrade level and story step, each kind apart', async () => {
    const { items, player } = await make();
    const id = await player();
    expect(await items.levels(id)).toEqual({});
    expect(await items.steps(id)).toEqual({});
    await items.setLevel(id, 'banking', 1);
    await items.setLevel(id, 'banking', 2);
    await items.setLevel(id, 'stash', 1);
    await items.setStep(id, 'bank-1', 3);
    await items.setStep(id, 'banking', 1); // same key, other kind
    expect(await items.levels(id)).toEqual({ banking: 2, stash: 1 });
    expect(await items.steps(id)).toEqual({ 'bank-1': 3, banking: 1 });
  });
});

describe.skipIf(!TEST_DATABASE_URL)('player_items migration', () => {
  it('moves looks, chips, upgrades and story steps out of the old tables', async () => {
    const { db, drop } = await freshPg(pgMigrations.slice(0, 25));
    drops.push(drop);
    const id = await newPlayer(db);
    await db.query('INSERT INTO player_loadout (player_id, choice) VALUES ($1, $2)', [
      id,
      JSON.stringify({ paint: 'paint-gold' }),
    ]);
    await db.query("INSERT INTO player_collectibles (player_id, chip) VALUES ($1, 'city:3')", [id]);
    await db.query(
      "INSERT INTO player_upgrades (player_id, upgrade, level) VALUES ($1, 'stash', 2)",
      [id],
    );
    await db.query("INSERT INTO player_story (player_id, chain, step) VALUES ($1, 'bank-2', 1)", [
      id,
    ]);
    await migratePg(db);
    const items = new PgPlayerItems(db);
    expect(await items.looks(id)).toEqual({ paint: 'paint-gold' });
    expect([...(await items.found(id))]).toEqual(['city:3']);
    expect(await items.levels(id)).toEqual({ stash: 2 });
    expect(await items.steps(id)).toEqual({ 'bank-2': 1 });
    expect(await db.query("SELECT to_regclass('player_loadout') AS t")).toEqual([{ t: null }]);
  });
});
