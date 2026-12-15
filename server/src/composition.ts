import { randomUUID } from 'node:crypto';
import type {
  AnalyticsSettings,
  ProgressionSettings,
  ModesSettings,
  StorySettings,
  CityDbSettings,
  CitySettings,
  CombatSettings,
  HeistSettings,
  TutorialSettings,
  WorldSettings,
} from '@heist/shared';
import { FanOutSink, type AttemptSink } from './analytics/AttemptSink';
import type { PracticeTopic } from './challenges/PracticeSocket';
import { ReviewKeeper } from './analytics/ReviewKeeper';
import { ChallengeMessageHandler } from './challenges/ChallengeMessageHandler';
import { ChallengeService, type ChallengeLogger } from './challenges/ChallengeService';
import { QuestionSelector } from './challenges/QuestionSelector';
import type { ConceptReader } from './concepts/ConceptStore';
import { worldSettingsFrom } from './config/SettingsReader';
import type { GameContent } from './content/GameContent';
import type { QuestionReader } from './questions/QuestionRepository';
import { Grader } from './sql/Grader';
import type { SandboxRunner } from './sql/SandboxRunner';
import { WorkerSandboxRunner, type SandboxStats } from './sql/WorkerSandboxRunner';
import type { SandboxSizing } from './sql/sandboxSizing';
import { builtInDatasets } from './variants/datasets';
import { VariantBuilder } from './variants/VariantBuilder';

export interface ChallengeStack {
  readonly handler: ChallengeMessageHandler;
  /** How busy the grader is (none when SQL runs in-process, as in tests). */
  sandboxStats(): SandboxStats | undefined;
  /** Sends each player their review after a round; bind it to the match. */
  readonly review: ReviewKeeper;
  /** Heist rules as the admin has set them (read when a match starts). */
  heistSettings(): HeistSettings;
  /** Guns as the admin has set them (read when a match starts and at each new round). */
  combatSettings(): CombatSettings;
  /** How learning is measured (marks, thresholds). */
  analyticsSettings(): AnalyticsSettings;
  /** XP and ranks. */
  progressionSettings(): ProgressionSettings;
  /** The game modes a class can pick. */
  modesSettings(): ModesSettings;
  /** The story's fixers, chains, scenes and barks. */
  storySettings(): StorySettings;
  /** The city database's requests and limits. */
  cityDbSettings(): CityDbSettings;
  /** Heist rules, cars and time of day, read again at each new round. */
  worldSettings(): WorldSettings;
  /** City generation settings, read when a match is created. */
  citySettings(): CitySettings;
  /** The tutorial as the admin has set it (read for every new tutorial room). */
  tutorialSettings(): TutorialSettings;
  /** A question's slug by id (assessments list questions by id). */
  slugOf(questionId: number): string | undefined;
  /** Topics a student can drill on their own (Phase 16.9). */
  practiceTopics(): PracticeTopic[];
  /** Read questions and settings again (the admin edited something). */
  reload(): Promise<void>;
  close(): Promise<void>;
}

export interface ChallengeStackOptions {
  readonly logger?: ChallengeLogger;
  /** Tests run SQL in-process; production isolates it in worker threads. */
  readonly sandbox?: SandboxRunner;
  /** Size of the sandbox pool this stack starts when `sandbox` is not given. */
  readonly sandboxSizing?: SandboxSizing;
  readonly matchSeed?: string;
  /** Hears what happens to every issued question (the learning record). */
  readonly attempts?: AttemptSink;
  /** Concept cards for the free hint steps (default: the content's). */
  readonly concepts?: ConceptReader;
  readonly now?: () => number;
}

/**
 * Wires everything a match needs to serve SQL challenges from the game's content. The single
 * place that `new`s the concrete challenge services.
 */
export function buildChallengeStack(
  content: GameContent,
  options: ChallengeStackOptions = {},
): ChallengeStack {
  const { questions, settings } = content;
  const sandbox = options.sandbox ?? new WorkerSandboxRunner({ ...options.sandboxSizing });
  const concepts = options.concepts ?? content.concepts;
  const review = new ReviewKeeper(concepts);
  const service = new ChallengeService({
    matchSeed: options.matchSeed ?? randomUUID(),
    selector: new QuestionSelector(questions),
    variants: new VariantBuilder(builtInDatasets),
    grader: new Grader(sandbox),
    settings,
    ...(options.logger ? { logger: options.logger } : {}),
    attempts: options.attempts ? new FanOutSink([options.attempts, review]) : review,
    ...(concepts ? { concepts } : {}),
    ...(options.now ? { now: options.now } : {}),
  });
  return {
    review,
    sandboxStats: () => (sandbox instanceof WorkerSandboxRunner ? sandbox.stats() : undefined),
    handler: new ChallengeMessageHandler(service, settings, options.now, {
      run: (job) => sandbox.run(job),
      settings: () => settings.cityDbSettings(),
    }),
    heistSettings: () => settings.heistSettings(),
    combatSettings: () => settings.combatSettings(),
    tutorialSettings: () => settings.tutorialSettings(),
    practiceTopics: () => practiceTopicsOf(questions, concepts),
    slugOf: (id) => questions.getById(id)?.slug,
    analyticsSettings: () => settings.analyticsSettings(),
    progressionSettings: () => settings.progressionSettings(),
    modesSettings: () => settings.modesSettings(),
    storySettings: () => settings.storySettings(),
    cityDbSettings: () => settings.cityDbSettings(),
    worldSettings: () => worldSettingsFrom(settings),
    citySettings: () => settings.citySettings(),
    reload: () => content.reload(),
    close: () => sandbox.close(),
  };
}

/** Every topic that has an enabled question, with its concept card title and the tiers it appears in. */
function practiceTopicsOf(questions: QuestionReader, concepts: ConceptReader): PracticeTopic[] {
  const by = new Map<string, { questions: number; tiers: Set<number> }>();
  for (const q of questions.list({ enabled: true }))
    for (const topic of q.template.topic) {
      const t = by.get(topic) ?? { questions: 0, tiers: new Set<number>() };
      t.questions++;
      t.tiers.add(q.template.tier);
      by.set(topic, t);
    }
  return [...by]
    .map(([topic, t]) => ({
      topic,
      title: concepts.get(topic)?.title ?? topic,
      questions: t.questions,
      tiers: [...t.tiers].sort(),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
}
