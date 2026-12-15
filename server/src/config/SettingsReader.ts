import {
  DEFAULT_CHALLENGE_SETTINGS,
  DEFAULT_CHEAT_SETTINGS,
  DEFAULT_MODES_SETTINGS,
  DEFAULT_NAME_RULES,
  DEFAULT_PRIVACY_SETTINGS,
  DEFAULT_REWARD_TIERS,
  DEFAULT_STORY_SETTINGS,
  challengeSettingsSchema,
  cheatSettingsSchema,
  modesSettingsSchema,
  nameRulesSchema,
  privacySettingsSchema,
  storySettingsSchema,
  type ChallengeSettings,
  type CheatSettings,
  type ModesSettings,
  type NameRules,
  type PrivacySettings,
  type StorySettings,
  type TierRange,
} from '@heist/shared';

// SOLID: I + D — Why: game code needs to *read* what teachers and admins may change and nothing
// else; depending on this tiny interface lets tests pass fixed values. Everything else the game
// uses (heist rules, guns, cars, the city, the sky, ranks, …) is a fixed value in shared/config.
export interface SettingsReader {
  challengeSettings(): ChallengeSettings;
  /** The game modes a class can pick (Phase 28). */
  modesSettings(): ModesSettings;
  /** The story: fixers, chains, scenes and barks (Phase 32). */
  storySettings(): StorySettings;
  cheatSettings(): CheatSettings;
  /** Tier range for a reward key, or undefined if the reward is unknown. */
  rewardTiers(rewardKey: string): TierRange | undefined;
}

/** Fixed settings, for tests and tools. */
export class StaticSettings implements SettingsReader {
  constructor(
    private readonly challenges: ChallengeSettings = DEFAULT_CHALLENGE_SETTINGS,
    private readonly tiers: Readonly<Record<string, TierRange>> = DEFAULT_REWARD_TIERS,
  ) {}

  challengeSettings = () => this.challenges;
  modesSettings = () => DEFAULT_MODES_SETTINGS;
  storySettings = () => DEFAULT_STORY_SETTINGS;
  cheatSettings = () => DEFAULT_CHEAT_SETTINGS;
  rewardTiers = (rewardKey: string) => this.tiers[rewardKey];
}

export const CHALLENGE_SETTINGS_KEY = 'challenges';
export const NAME_RULES_KEY = 'names';
export const PRIVACY_SETTINGS_KEY = 'privacy';
export const MODES_SETTINGS_KEY = 'modes';
export const STORY_SETTINGS_KEY = 'story';
export const CHEAT_SETTINGS_KEY = 'cheat';

/** A stored section, or its defaults when missing or no longer valid. */
function sectionFrom<T>(
  raw: unknown,
  schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } },
  fallback: T,
): T {
  if (raw === undefined) return fallback;
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : fallback;
}

/**
 * How each stored settings section turns into values: stored JSON over the
 * defaults, and the defaults again when the stored value is missing or invalid.
 * The game's reader and the admin's editor both use these, so they cannot disagree.
 */
export const settingsParsers = {
  challengeFrom: (raw: unknown): ChallengeSettings =>
    sectionFrom(raw, challengeSettingsSchema, DEFAULT_CHALLENGE_SETTINGS),
  modesFrom: (raw: unknown): ModesSettings =>
    sectionFrom(raw, modesSettingsSchema, DEFAULT_MODES_SETTINGS),
  storyFrom: (raw: unknown): StorySettings =>
    sectionFrom(raw, storySettingsSchema, DEFAULT_STORY_SETTINGS),
  cheatFrom: (raw: unknown): CheatSettings =>
    sectionFrom(raw, cheatSettingsSchema, DEFAULT_CHEAT_SETTINGS),
  namesFrom: (raw: unknown): NameRules => sectionFrom(raw, nameRulesSchema, DEFAULT_NAME_RULES),
  privacyFrom: (raw: unknown): PrivacySettings =>
    sectionFrom(raw, privacySettingsSchema, DEFAULT_PRIVACY_SETTINGS),
} as const;

/** The stored settings and reward tiers, as the content holds them. */
interface Stored {
  readonly settings?: Readonly<Record<string, unknown>>;
  readonly rewards?: Readonly<Record<string, TierRange>>;
}

/**
 * Admin overrides on top of the shared defaults. Invalid stored values fall back to defaults
 * rather than breaking a live match. Each section is parsed once until the content is reloaded.
 */
export class StoredSettings implements SettingsReader {
  private seen: Stored | undefined;
  private parsed = new Map<string, unknown>();

  constructor(private readonly stored: () => Stored) {}

  challengeSettings(): ChallengeSettings {
    return this.section(CHALLENGE_SETTINGS_KEY, settingsParsers.challengeFrom);
  }

  modesSettings(): ModesSettings {
    return this.section(MODES_SETTINGS_KEY, settingsParsers.modesFrom);
  }

  storySettings(): StorySettings {
    return this.section(STORY_SETTINGS_KEY, settingsParsers.storyFrom);
  }

  cheatSettings(): CheatSettings {
    return this.section(CHEAT_SETTINGS_KEY, settingsParsers.cheatFrom);
  }

  rewardTiers(rewardKey: string): TierRange | undefined {
    return this.stored().rewards?.[rewardKey] ?? DEFAULT_REWARD_TIERS[rewardKey];
  }

  private section<T>(key: string, parse: (raw: unknown) => T): T {
    const stored = this.stored();
    if (stored !== this.seen) {
      this.seen = stored;
      this.parsed = new Map();
    }
    if (!this.parsed.has(key)) this.parsed.set(key, parse(stored.settings?.[key]));
    return this.parsed.get(key) as T;
  }
}
