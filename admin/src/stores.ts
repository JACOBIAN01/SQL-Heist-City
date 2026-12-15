import {
  PgCustomHeistRepository,
  type CustomHeistRepository,
} from '@heist/server/classes/CustomHeistRepository';
import { PgContractStore, type ContractStore } from '@heist/server/progress/ContractStore';
import { PgLoadoutStore, type LoadoutStore } from '@heist/server/progress/LoadoutStore';
import { PgProgressStore, type ProgressStore } from '@heist/server/progress/ProgressStore';
import type { SettingsStore } from '@heist/server/config/SettingsStore';
import { PgSettingsStore } from '@heist/server/config/SettingsStore';
import type { PgDatabase } from '@heist/server/pg/PgDatabase';
import { PgQuestionStore } from '@heist/server/questions/PgQuestionStore';
import type { QuestionStore } from '@heist/server/questions/QuestionStore';
import { PgClassRepository, type ClassRepository } from '@heist/server/classes/ClassRepository';
import {
  PgAttemptStore,
  PgProfileStore,
  type AttemptStore,
  type ProfileStore,
} from '@heist/server/analytics/AttemptStore';
import { PgConceptStore, type ConceptStore } from '@heist/server/concepts/ConceptStore';
import { PgAssessmentStore, type AssessmentStore } from '@heist/server/classes/AssessmentStore';
import { PgClassResults, type ClassResultRepository } from '@heist/server/classes/ClassResults';
import {
  PgPlayerRepository,
  PgPlayerSessions,
  type PlayerRepository,
  type PlayerSessions,
} from '@heist/server/players/PlayerRepository';
import { PgAuditLog, type AuditLog } from './audit/AuditLog';
import { PgSessionStore, type SessionStore } from './auth/SessionStore';
import { PgUserRepository, type UserRepository } from './auth/UserRepository';
import { PgPoolRepository, type PoolRepository } from './pools/PoolRepository';

import {
  PgPlayerSettingsStore,
  type PlayerSettingsStore,
} from '@heist/server/players/PlayerSettingsStore';
import { PgBriefStore, type BriefStore } from '@heist/server/analytics/BriefStore';
/** Everything the admin persists, behind async interfaces (tests can swap one for a fake). */
export interface AdminStores {
  readonly questions: QuestionStore;
  readonly users: UserRepository;
  readonly audit: AuditLog;
  readonly pools: PoolRepository;
  readonly settings: SettingsStore;
  /** Players who sign in with Google. */
  readonly players: PlayerRepository;
  /** Teachers' classes, their question sets and rosters. */
  readonly classes: ClassRepository;
  /** Teachers' own heists (Phase 34.5). */
  readonly customHeists: CustomHeistRepository;
  /** Finished rounds of classes (written by the game server). */
  readonly classResults: ClassResultRepository;
  /** The learning record (written by the game server). */
  readonly concepts: ConceptStore;
  readonly assessments: AssessmentStore;
  readonly attempts: AttemptStore;
  readonly profiles: ProfileStore;
  /** Open briefs handed in from the game, and their marks. */
  readonly briefs: BriefStore;
  /** Each player's own settings (keys, sensitivity, accessibility). */
  readonly playerSettings: PlayerSettingsStore;
  readonly progress: ProgressStore;
  readonly loadout: LoadoutStore;
  readonly contracts: ContractStore;
  playerSessions(ttlMs: number, now: () => number): PlayerSessions;
  sessions(ttlMs: number, now: () => number): SessionStore;
}

export function pgStores(db: PgDatabase): AdminStores {
  return {
    questions: new PgQuestionStore(db),
    users: new PgUserRepository(db),
    audit: new PgAuditLog(db),
    pools: new PgPoolRepository(db),
    settings: new PgSettingsStore(db),
    players: new PgPlayerRepository(db),
    classes: new PgClassRepository(db),
    customHeists: new PgCustomHeistRepository(db),
    classResults: new PgClassResults(db),
    concepts: new PgConceptStore(db),
    assessments: new PgAssessmentStore(db),
    attempts: new PgAttemptStore(db),
    profiles: new PgProfileStore(db),
    briefs: new PgBriefStore(db),
    playerSettings: new PgPlayerSettingsStore(db),
    progress: new PgProgressStore(db),
    loadout: new PgLoadoutStore(db),
    contracts: new PgContractStore(db),
    playerSessions: (ttl, now) => new PgPlayerSessions(db, ttl, now),
    sessions: (ttl, now) => new PgSessionStore(db, ttl, now),
  };
}
