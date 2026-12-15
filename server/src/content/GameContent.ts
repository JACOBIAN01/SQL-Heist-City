import type { StoredConcept, TierRange } from '@heist/shared';
import { PgConceptStore, type ConceptReader } from '../concepts/ConceptStore';
import { StoredSettings, type SettingsReader } from '../config/SettingsReader';
import type { PgDatabase } from '../pg/PgDatabase';
import { PgQuestionStore } from '../questions/PgQuestionStore';
import type {
  QuestionFilter,
  QuestionReader,
  StoredQuestion,
} from '../questions/QuestionRepository';

/** What the admin keeps in the database for the game: questions, settings, reward tiers, cards. */
export interface ContentData {
  readonly questions: readonly StoredQuestion[];
  /** The stored JSON of each settings key. */
  readonly settings?: Readonly<Record<string, unknown>>;
  /** Reward tiers the admin has changed, by reward key. */
  readonly rewards?: Readonly<Record<string, TierRange>>;
  readonly concepts?: readonly StoredConcept[];
}

/**
 * The game's content, held in memory and read without waiting.
 * Why: the 20 Hz loop and the challenge code read synchronously, so the database is read once at
 * start and again whenever the admin says something changed (`reload`), never during play.
 */
export class GameContent {
  private data: ContentData;
  private lists = new Map<string, StoredQuestion[]>();
  private cards = new Map<string, StoredConcept>();

  readonly settings: SettingsReader;

  constructor(
    data: ContentData,
    private readonly load?: () => Promise<ContentData>,
  ) {
    this.data = data;
    this.index();
    this.settings = new StoredSettings(() => this.data);
  }

  /** Reads everything from PostgreSQL. */
  static async from(pg: PgDatabase): Promise<GameContent> {
    const load = () => loadContent(pg);
    return new GameContent(await load(), load);
  }

  readonly questions: QuestionReader = {
    getById: (id) => this.data.questions.find((q) => q.id === id),
    getBySlug: (slug) => this.data.questions.find((q) => q.slug === slug),
    list: (filter = {}) => this.list(filter),
  };

  readonly concepts: ConceptReader = { get: (topic) => this.cards.get(topic) };

  /** Reads the database again (the admin changed something). */
  async reload(): Promise<void> {
    if (!this.load) return;
    this.data = await this.load();
    this.index();
  }

  private index(): void {
    this.lists = new Map();
    this.cards = new Map((this.data.concepts ?? []).map((c) => [c.topic, c]));
  }

  private list(filter: QuestionFilter): StoredQuestion[] {
    const key = JSON.stringify([filter.tierMin, filter.tierMax, filter.enabled, filter.topic]);
    let found = this.lists.get(key);
    if (!found) {
      found = this.data.questions.filter(
        (q) =>
          (filter.tierMin === undefined || q.template.tier >= filter.tierMin) &&
          (filter.tierMax === undefined || q.template.tier <= filter.tierMax) &&
          (filter.enabled === undefined || q.enabled === filter.enabled) &&
          (filter.topic === undefined || q.template.topic.includes(filter.topic)),
      );
      this.lists.set(key, found);
    }
    return found;
  }
}

async function loadContent(pg: PgDatabase): Promise<ContentData> {
  const [questions, settings, rewards, concepts] = await Promise.all([
    new PgQuestionStore(pg).list(),
    pg.query<{ key: string; value_json: unknown }>('SELECT key, value_json FROM settings'),
    pg.query<{ reward_key: string; tier_min: number; tier_max: number }>(
      'SELECT reward_key, tier_min, tier_max FROM reward_map',
    ),
    new PgConceptStore(pg).list(),
  ]);
  return {
    questions,
    settings: Object.fromEntries(settings.map((s) => [s.key, s.value_json])),
    rewards: Object.fromEntries(
      rewards.map((r) => [r.reward_key, { min: r.tier_min, max: r.tier_max }]),
    ),
    concepts,
  };
}
