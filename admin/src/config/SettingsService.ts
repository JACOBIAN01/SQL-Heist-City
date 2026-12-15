import {
  CHEAT_CODE_MAX_LENGTH,
  CHEAT_CODE_MIN_LENGTH,
  DEFAULT_CHALLENGE_SETTINGS,
  DEFAULT_CHEAT_SETTINGS,
  DEFAULT_MODES_SETTINGS,
  DEFAULT_NAME_RULES,
  DEFAULT_PRIVACY_SETTINGS,
  DEFAULT_REWARD_TIERS,
  DEFAULT_STORY_SETTINGS,
  challengeSettingsSchema,
  cheatAdminView,
  cheatSettingsSchema,
  modesSettingsSchema,
  nameRulesSchema,
  privacySettingsSchema,
  storySettingsSchema,
  type AdminUser,
  type ChallengeSettings,
  type CheatAdminView,
  type RewardMapUpdate,
  type RewardTierEntry,
} from '@heist/shared';
import {
  settingsParsers,
  CHALLENGE_SETTINGS_KEY,
  CHEAT_SETTINGS_KEY,
  MODES_SETTINGS_KEY,
  NAME_RULES_KEY,
  PRIVACY_SETTINGS_KEY,
  STORY_SETTINGS_KEY,
} from '@heist/server/config/SettingsReader';
import type { SettingsStore } from '@heist/server/config/SettingsStore';
import { hashCode } from '@heist/server/security/CodeHash';
import type { ZodType } from 'zod';
import { HttpError } from '../http/errors';
import type { AdminEventBus } from '../events/AdminEvents';

/** Writes gameplay settings; reads go through the same reader the game uses. */
export class SettingsService {
  constructor(
    private readonly store: SettingsStore,
    private readonly events: AdminEventBus,
  ) {}

  private async current<T>(key: string, parse: (raw: unknown) => T): Promise<T> {
    return parse(await this.store.get(key));
  }

  private async rewardTiersOf(key: string): Promise<{ min: number; max: number }> {
    const o = (await this.store.rewardOverrides()).find((r) => r.key === key);
    return o
      ? { min: o.min, max: o.max }
      : (DEFAULT_REWARD_TIERS[key] as { min: number; max: number });
  }

  async challengeSettings(): Promise<{ current: ChallengeSettings; defaults: ChallengeSettings }> {
    return {
      current: await this.current(CHALLENGE_SETTINGS_KEY, settingsParsers.challengeFrom),
      defaults: DEFAULT_CHALLENGE_SETTINGS,
    };
  }

  /** Merges a partial change into the current values; the full result is validated. */
  async updateChallengeSettings(changes: unknown, actor: AdminUser): Promise<ChallengeSettings> {
    const before = await this.current(CHALLENGE_SETTINGS_KEY, settingsParsers.challengeFrom);
    const parsed = challengeSettingsSchema.safeParse({ ...before, ...(changes as object) });
    if (!parsed.success) {
      throw new HttpError(
        400,
        'validation_failed',
        'Some settings are invalid',
        parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
    }
    await this.store.put(CHALLENGE_SETTINGS_KEY, parsed.data);
    this.events.publish({
      type: 'settings_changed',
      key: CHALLENGE_SETTINGS_KEY,
      actor: { id: actor.id, email: actor.email },
      before,
      after: parsed.data,
    });
    return parsed.data;
  }

  /** The cheat code settings as the admin sees them: never the hash, only whether a code is set. */
  async cheatSettings(): Promise<{ current: CheatAdminView; defaults: CheatAdminView }> {
    return {
      current: cheatAdminView(await this.current(CHEAT_SETTINGS_KEY, settingsParsers.cheatFrom)),
      defaults: cheatAdminView(DEFAULT_CHEAT_SETTINGS),
    };
  }

  /**
   * Changes the cheat settings. A new code arrives as `newCode`, is checked for length and stored
   * only as a hash; `codeHash` in the request is ignored, so a hash can never be planted. The audit
   * trail records that the code changed, never the code or its hash.
   */
  async updateCheatSettings(changes: unknown, actor: AdminUser): Promise<CheatAdminView> {
    if (typeof changes !== 'object' || changes === null || Array.isArray(changes))
      throw new HttpError(400, 'validation_failed', 'Cheat settings must be an object');
    const {
      newCode,
      codeHash: _ignored,
      codeSet: _view,
      ...rest
    } = changes as Record<string, unknown>;
    const before = await this.current(CHEAT_SETTINGS_KEY, settingsParsers.cheatFrom);
    let codeHash = before.codeHash;
    if (newCode !== undefined) {
      if (
        typeof newCode !== 'string' ||
        newCode.length < CHEAT_CODE_MIN_LENGTH ||
        newCode.length > CHEAT_CODE_MAX_LENGTH
      )
        throw new HttpError(
          400,
          'validation_failed',
          `The code must be ${CHEAT_CODE_MIN_LENGTH} to ${CHEAT_CODE_MAX_LENGTH} characters`,
        );
      codeHash = await hashCode(newCode);
    }
    const parsed = cheatSettingsSchema.safeParse({ ...before, ...rest, codeHash });
    if (!parsed.success) {
      throw new HttpError(
        400,
        'validation_failed',
        'Some settings are invalid',
        parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
    }
    if (parsed.data.scope !== 'off' && parsed.data.codeHash === '')
      throw new HttpError(400, 'validation_failed', 'Set a code before switching the cheat on');
    await this.store.put(CHEAT_SETTINGS_KEY, parsed.data);
    this.events.publish({
      type: 'settings_changed',
      key: CHEAT_SETTINGS_KEY,
      actor: { id: actor.id, email: actor.email },
      before: { ...cheatAdminView(before), codeChanged: false },
      after: { ...cheatAdminView(parsed.data), codeChanged: codeHash !== before.codeHash },
    });
    return cheatAdminView(parsed.data);
  }

  /** An editable section: what is stored now, and the defaults. */
  async section(name: SectionName): Promise<{ current: object; defaults: object }> {
    const spec = SECTIONS[name];
    return { current: await this.current(spec.key, spec.parse), defaults: spec.defaults };
  }

  /**
   * Merges a partial change into the section (nested objects field by field,
   * so changing one fixer's line keeps the rest) and validates the whole.
   */
  async updateSection(name: SectionName, changes: unknown, actor: AdminUser): Promise<object> {
    const spec = SECTIONS[name];
    if (typeof changes !== 'object' || changes === null || Array.isArray(changes))
      throw new HttpError(400, 'validation_failed', `${name} settings must be an object`);
    const before = await this.current(spec.key, spec.parse);
    const parsed = spec.schema.safeParse(mergeDeep(before, changes));
    if (!parsed.success) {
      throw new HttpError(
        400,
        'validation_failed',
        'Some settings are invalid',
        parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
    }
    await this.store.put(spec.key, parsed.data);
    this.events.publish({
      type: 'settings_changed',
      key: spec.key,
      actor: { id: actor.id, email: actor.email },
      before,
      after: parsed.data,
    });
    return parsed.data as object;
  }

  async rewardMap(): Promise<RewardTierEntry[]> {
    const overrides = new Set((await this.store.rewardOverrides()).map((r) => r.key));
    return Promise.all(
      Object.keys(DEFAULT_REWARD_TIERS).map(async (key) => {
        const tiers = await this.rewardTiersOf(key);
        return { key, min: tiers.min, max: tiers.max, isDefault: !overrides.has(key) };
      }),
    );
  }

  /** Saves overrides; entries equal to the default remove the override. */
  async updateRewardMap(update: RewardMapUpdate, actor: AdminUser): Promise<RewardTierEntry[]> {
    for (const r of update.rewards) {
      if (!(r.key in DEFAULT_REWARD_TIERS))
        throw new HttpError(400, 'unknown_reward', `Unknown reward "${r.key}"`);
      if (r.min > r.max)
        throw new HttpError(400, 'validation_failed', `${r.key}: min must be ≤ max`);
    }
    const before = await this.rewardMap();
    await this.store.applyRewards(
      update.rewards.map((r) => {
        const def = DEFAULT_REWARD_TIERS[r.key] as { min: number; max: number };
        const same = def.min === r.min && def.max === r.max;
        return { key: r.key, override: same ? null : { min: r.min, max: r.max } };
      }),
    );
    const after = await this.rewardMap();
    this.events.publish({
      type: 'settings_changed',
      key: 'reward_map',
      actor: { id: actor.id, email: actor.email },
      before,
      after,
    });
    return after;
  }
}

export type SectionName = 'names' | 'privacy' | 'modes' | 'story';
export const SECTION_NAMES: readonly SectionName[] = ['names', 'privacy', 'modes', 'story'];

interface SectionSpec {
  readonly key: string;
  readonly schema: ZodType;
  readonly defaults: object;
  readonly parse: (raw: unknown) => object;
}

// Pattern: Registry — Why: an editable settings section is one entry here (key, schema, defaults,
// reader), not another copy of the validate-store-publish code.
const SECTIONS: Readonly<Record<SectionName, SectionSpec>> = {
  names: {
    key: NAME_RULES_KEY,
    schema: nameRulesSchema,
    defaults: DEFAULT_NAME_RULES,
    parse: settingsParsers.namesFrom,
  },
  privacy: {
    key: PRIVACY_SETTINGS_KEY,
    schema: privacySettingsSchema,
    defaults: DEFAULT_PRIVACY_SETTINGS,
    parse: settingsParsers.privacyFrom,
  },
  story: {
    key: STORY_SETTINGS_KEY,
    schema: storySettingsSchema,
    defaults: DEFAULT_STORY_SETTINGS,
    parse: settingsParsers.storyFrom,
  },
  modes: {
    key: MODES_SETTINGS_KEY,
    schema: modesSettingsSchema,
    defaults: DEFAULT_MODES_SETTINGS,
    parse: settingsParsers.modesFrom,
  },
};

const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** `changes` laid over `base`, nested plain objects merged key by key. */
function mergeDeep(base: unknown, changes: unknown): unknown {
  if (!isPlain(base) || !isPlain(changes)) return changes;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(changes)) out[k] = k in base ? mergeDeep(base[k], v) : v;
  return out;
}
