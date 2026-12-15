import type { LookChoice } from '@heist/shared';
import type { PgDatabase } from '../pg/PgDatabase';

/** What a student wears. */
export interface LoadoutStore {
  looks(playerId: number): Promise<LookChoice>;
  putLooks(playerId: number, choice: LookChoice): Promise<void>;
  /** Removes it (the database also does this with the account). */
  removeLooks(playerId: number): Promise<void>;
}

/** The data chips and districts a student has found (keys such as `heist-city:7`). */
export interface CollectionStore {
  found(playerId: number): Promise<ReadonlySet<string>>;
  /** Records a find; false if it was already recorded. */
  addFind(playerId: number, chip: string): Promise<boolean>;
}

/** The safehouse upgrades a student owns. */
export interface UpgradeStore {
  /** Level owned of each upgrade the student has bought. */
  levels(playerId: number): Promise<Readonly<Record<string, number>>>;
  setLevel(playerId: number, upgrade: string, level: number): Promise<void>;
}

/** How far a student is through the story. */
export interface StoryStore {
  /** Steps finished in each chain, by bank (`bank-3` → 2). */
  steps(playerId: number): Promise<Readonly<Record<string, number>>>;
  setStep(playerId: number, chain: string, step: number): Promise<void>;
}

/** The four kinds of small thing a student keeps, one row each in `player_items`. */
type Kind = 'look' | 'chip' | 'upgrade' | 'story';

// Pattern: Repository + Interface Segregation — Why: looks, chips, upgrades and story steps are
// the same shape (a few keyed values per student), so one table and one class keep them, while
// each game system still sees only the narrow interface it needs. PostgreSQL in production,
// memory in tests, one contract for both.
export interface PlayerItems extends LoadoutStore, CollectionStore, UpgradeStore, StoryStore {}

export class PgPlayerItems implements PlayerItems {
  constructor(private readonly db: PgDatabase) {}

  private async all(playerId: number, kind: Kind) {
    return this.db.query<{ key: string; value: unknown }>(
      'SELECT key, value FROM player_items WHERE player_id = $1 AND kind = $2',
      [playerId, kind],
    );
  }

  private async put(playerId: number, kind: Kind, key: string, value: unknown) {
    await this.db.query(
      `INSERT INTO player_items (player_id, kind, key, value) VALUES ($1, $2, $3, $4)
       ON CONFLICT (player_id, kind, key) DO UPDATE SET value = excluded.value, at = now()`,
      [playerId, kind, key, JSON.stringify(value)],
    );
  }

  private async numbers(playerId: number, kind: Kind) {
    const rows = await this.all(playerId, kind);
    return Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]));
  }

  async looks(playerId: number) {
    return ((await this.all(playerId, 'look'))[0]?.value ?? {}) as LookChoice;
  }

  putLooks(playerId: number, choice: LookChoice) {
    return this.put(playerId, 'look', '', choice);
  }

  async removeLooks(playerId: number) {
    await this.db.query("DELETE FROM player_items WHERE player_id = $1 AND kind = 'look'", [
      playerId,
    ]);
  }

  async found(playerId: number) {
    return new Set((await this.all(playerId, 'chip')).map((r) => r.key));
  }

  async addFind(playerId: number, chip: string) {
    const rows = await this.db.query(
      `INSERT INTO player_items (player_id, kind, key, value) VALUES ($1, 'chip', $2, 'true')
       ON CONFLICT DO NOTHING RETURNING key`,
      [playerId, chip],
    );
    return rows.length > 0;
  }

  levels(playerId: number) {
    return this.numbers(playerId, 'upgrade');
  }

  setLevel(playerId: number, upgrade: string, level: number) {
    return this.put(playerId, 'upgrade', upgrade, level);
  }

  steps(playerId: number) {
    return this.numbers(playerId, 'story');
  }

  setStep(playerId: number, chain: string, step: number) {
    return this.put(playerId, 'story', chain, step);
  }
}

export class InMemoryPlayerItems implements PlayerItems {
  private readonly rows = new Map<string, Map<string, unknown>>();

  private of(playerId: number, kind: Kind) {
    const id = `${playerId}:${kind}`;
    const map = this.rows.get(id) ?? new Map<string, unknown>();
    this.rows.set(id, map);
    return map;
  }

  private numbers(playerId: number, kind: Kind) {
    return Promise.resolve(
      Object.fromEntries([...this.of(playerId, kind)].map(([k, v]) => [k, Number(v)])),
    );
  }

  async looks(playerId: number) {
    return (this.of(playerId, 'look').get('') ?? {}) as LookChoice;
  }

  async putLooks(playerId: number, choice: LookChoice) {
    this.of(playerId, 'look').set('', choice);
  }

  async removeLooks(playerId: number) {
    this.of(playerId, 'look').clear();
  }

  async found(playerId: number) {
    return new Set(this.of(playerId, 'chip').keys());
  }

  async addFind(playerId: number, chip: string) {
    const chips = this.of(playerId, 'chip');
    if (chips.has(chip)) return false;
    chips.set(chip, true);
    return true;
  }

  levels(playerId: number) {
    return this.numbers(playerId, 'upgrade');
  }

  async setLevel(playerId: number, upgrade: string, level: number) {
    this.of(playerId, 'upgrade').set(upgrade, level);
  }

  steps(playerId: number) {
    return this.numbers(playerId, 'story');
  }

  async setStep(playerId: number, chain: string, step: number) {
    this.of(playerId, 'story').set(chain, step);
  }
}
