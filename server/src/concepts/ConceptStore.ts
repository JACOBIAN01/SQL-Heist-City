import type { ConceptCard, StoredConcept } from '@heist/shared';
import type { PgDatabase } from '../pg/PgDatabase';

export interface ConceptVersion extends ConceptCard {
  readonly version: number;
  readonly createdBy: string | null;
  readonly createdAt: string;
}

// Pattern: Repository (async) — Why: the admin edits cards through this; the game reads the cards it
// holds in memory through the synchronous ConceptReader below, so a hint never waits on the database.
export interface ConceptStore {
  list(): Promise<StoredConcept[]>;
  get(topic: string): Promise<StoredConcept | undefined>;
  /** Creates the card, or saves a new version of it; history is kept. */
  save(card: ConceptCard, actor: string | null): Promise<StoredConcept>;
  versions(topic: string): Promise<ConceptVersion[]>;
}

/** What the running game needs: look a card up by topic, no waiting. */
export interface ConceptReader {
  get(topic: string): StoredConcept | undefined;
}

export class NoConcepts implements ConceptReader {
  get(): undefined {
    return undefined;
  }
}

/** A fixed set of cards (tests and tools). */
export class StaticConcepts implements ConceptReader {
  private readonly byTopic: Map<string, StoredConcept>;

  constructor(cards: readonly ConceptCard[]) {
    this.byTopic = new Map(
      cards.map((c) => [c.topic, { ...c, version: 1, updatedAt: '', updatedBy: null }]),
    );
  }

  get(topic: string) {
    return this.byTopic.get(topic);
  }
}

interface PgRow {
  topic: string;
  title: string;
  nudge: string;
  body_md: string;
  version: number;
  updated_by: string | null;
  updated_at: Date;
  [column: string]: unknown;
}

const fromPg = (r: PgRow): StoredConcept => ({
  topic: r.topic,
  title: r.title,
  nudge: r.nudge,
  body_md: r.body_md,
  version: r.version,
  updatedBy: r.updated_by,
  updatedAt: r.updated_at.toISOString(),
});

export class PgConceptStore implements ConceptStore {
  constructor(private readonly db: PgDatabase) {}

  async list() {
    return (await this.db.query<PgRow>('SELECT * FROM concept_cards ORDER BY topic')).map(fromPg);
  }

  async get(topic: string) {
    const row = await this.db.one<PgRow>('SELECT * FROM concept_cards WHERE topic = $1', [topic]);
    return row && fromPg(row);
  }

  async save(card: ConceptCard, actor: string | null) {
    return this.db.tx(async (tx) => {
      const row = await tx.one<PgRow>(
        `INSERT INTO concept_cards (topic, title, nudge, body_md, version, updated_by)
         VALUES ($1, $2, $3, $4, 1, $5)
         ON CONFLICT (topic) DO UPDATE SET title = excluded.title, nudge = excluded.nudge,
           body_md = excluded.body_md, version = concept_cards.version + 1,
           updated_by = excluded.updated_by, updated_at = now()
         RETURNING *`,
        [card.topic, card.title, card.nudge, card.body_md, actor],
      );
      const saved = row as PgRow;
      await tx.query(
        'INSERT INTO concept_card_versions (topic, version, title, nudge, body_md, created_by) VALUES ($1, $2, $3, $4, $5, $6)',
        [card.topic, saved.version, card.title, card.nudge, card.body_md, actor],
      );
      return fromPg(saved);
    });
  }

  async versions(topic: string) {
    const rows = await this.db.query<PgRow & { created_by: string | null; created_at: Date }>(
      'SELECT * FROM concept_card_versions WHERE topic = $1 ORDER BY version',
      [topic],
    );
    return rows.map((r) => ({
      topic: r.topic,
      title: r.title,
      nudge: r.nudge,
      body_md: r.body_md,
      version: r.version,
      createdBy: r.created_by,
      createdAt: r.created_at.toISOString(),
    }));
  }
}
