import type { PgDatabase } from '../pg/PgDatabase';

export interface RewardChange {
  readonly key: string;
  readonly override: { readonly min: number; readonly max: number } | null;
}

export interface RewardOverride {
  readonly key: string;
  readonly min: number;
  readonly max: number;
}

// Pattern: Repository (async) — Why: the admin edits settings through this; the game reads the
// copy it holds in memory (SettingsReader), so the 20 Hz loop never waits on the database.
export interface SettingsStore {
  /** The stored JSON of a settings key, or undefined. */
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  rewardOverrides(): Promise<RewardOverride[]>;
  /** All reward changes land together or not at all; `null` removes an override. */
  applyRewards(changes: readonly RewardChange[]): Promise<void>;
  questionSlugExists(slug: string): Promise<boolean>;
}

export class PgSettingsStore implements SettingsStore {
  constructor(private readonly db: PgDatabase) {}

  async get(key: string): Promise<unknown> {
    return (
      await this.db.one<{ value_json: unknown }>('SELECT value_json FROM settings WHERE key = $1', [
        key,
      ])
    )?.value_json;
  }

  async put(key: string, value: unknown): Promise<void> {
    await this.db.query(
      `INSERT INTO settings (key, value_json) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json`,
      [key, JSON.stringify(value)],
    );
  }

  async rewardOverrides(): Promise<RewardOverride[]> {
    const rows = await this.db.query<{ reward_key: string; tier_min: number; tier_max: number }>(
      'SELECT reward_key, tier_min, tier_max FROM reward_map',
    );
    return rows.map((r) => ({ key: r.reward_key, min: r.tier_min, max: r.tier_max }));
  }

  async applyRewards(changes: readonly RewardChange[]): Promise<void> {
    await this.db.tx(async (tx) => {
      for (const { key, override } of changes) {
        if (override === null) {
          await tx.query('DELETE FROM reward_map WHERE reward_key = $1', [key]);
        } else {
          await tx.query(
            `INSERT INTO reward_map (reward_key, tier_min, tier_max) VALUES ($1, $2, $3)
             ON CONFLICT (reward_key) DO UPDATE SET tier_min = excluded.tier_min, tier_max = excluded.tier_max`,
            [key, override.min, override.max],
          );
        }
      }
    });
  }

  async questionSlugExists(slug: string): Promise<boolean> {
    return !!(await this.db.one('SELECT 1 FROM questions WHERE slug = $1 AND deleted_at IS NULL', [
      slug,
    ]));
  }
}
