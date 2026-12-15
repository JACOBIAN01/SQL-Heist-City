import type { QuestionTemplate } from '@heist/shared';
import type { QuestionFilter, QuestionVersion, StoredQuestion } from './QuestionRepository';

// Pattern: Repository (async) — Why: the admin writes through this without knowing the database.
// The game server keeps the synchronous QuestionReader over the questions it holds in memory:
// the 20 Hz loop never waits on a database.
export interface QuestionStore {
  getById(id: number): Promise<StoredQuestion | undefined>;
  getBySlug(slug: string): Promise<StoredQuestion | undefined>;
  list(filter?: QuestionFilter): Promise<StoredQuestion[]>;
  /** Creates version 1. Rejects with DuplicateSlugError if the slug is taken. */
  create(template: QuestionTemplate, actor: string | null): Promise<StoredQuestion>;
  update(id: number, template: QuestionTemplate, actor: string | null): Promise<StoredQuestion>;
  setEnabled(id: number, enabled: boolean, actor: string | null): Promise<StoredQuestion>;
  remove(id: number, actor: string | null): Promise<void>;
  versions(id: number): Promise<QuestionVersion[]>;
}
