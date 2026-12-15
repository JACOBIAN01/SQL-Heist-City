import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CHALLENGE_SETTINGS,
  DEFAULT_COMBAT_SETTINGS,
  DEFAULT_HEIST_SETTINGS,
  DEFAULT_PROGRESSION_SETTINGS,
  DEFAULT_TUTORIAL_SETTINGS,
  type TierRange,
} from '@heist/shared';
import {
  CHALLENGE_SETTINGS_KEY,
  COMBAT_SETTINGS_KEY,
  combatFrom,
  HEIST_SETTINGS_KEY,
  PROGRESSION_SETTINGS_KEY,
  StoredSettings,
  TUTORIAL_SETTINGS_KEY,
} from './SettingsReader';

/** A reader over stored values that a test changes as the admin would. */
function setup() {
  let stored: { settings: Record<string, unknown>; rewards: Record<string, TierRange> } = {
    settings: {},
    rewards: {},
  };
  return {
    reader: new StoredSettings(() => stored),
    put: (key: string, value: unknown) => {
      stored = { ...stored, settings: { ...stored.settings, [key]: value } };
    },
    reward: (key: string, min: number, max: number) => {
      stored = { ...stored, rewards: { ...stored.rewards, [key]: { min, max } } };
    },
  };
}

describe('StoredSettings', () => {
  it('returns defaults on an empty database', () => {
    const { reader } = setup();
    expect(reader.challengeSettings()).toEqual(DEFAULT_CHALLENGE_SETTINGS);
    expect(reader.rewardTiers('gun:rifle')).toEqual({ min: 4, max: 4 });
    expect(reader.rewardTiers('gun:laser')).toBeUndefined();
  });

  it('applies admin overrides on top of defaults', () => {
    const { reader, put, reward } = setup();
    put(CHALLENGE_SETTINGS_KEY, { lockoutSec: 5 });
    reward('gun:rifle', 2, 3);
    expect(reader.challengeSettings()).toEqual({ ...DEFAULT_CHALLENGE_SETTINGS, lockoutSec: 5 });
    expect(reader.rewardTiers('gun:rifle')).toEqual({ min: 2, max: 3 });
  });

  it('falls back to defaults when stored settings are invalid', () => {
    const { reader, put } = setup();
    put(CHALLENGE_SETTINGS_KEY, { lockoutSec: -1 });
    expect(reader.challengeSettings()).toEqual(DEFAULT_CHALLENGE_SETTINGS);
  });

  it('adds the people you can be to a catalogue saved before there were any', () => {
    const { reader, put } = setup();
    const ids = () => reader.progressionSettings().cosmetics.map((c) => c.id);
    const save = (cosmetics: readonly unknown[]) => put(PROGRESSION_SETTINGS_KEY, { cosmetics });
    const [hoodie, ...others] = DEFAULT_PROGRESSION_SETTINGS.cosmetics.filter(
      (c) => c.slot === 'person',
    );
    const coat = { id: 'outfit-coat', slot: 'outfit', name: 'Coat', color: 1 };

    save([coat]);
    expect(ids()).toEqual([hoodie?.id, ...others.map((c) => c.id), 'outfit-coat']);
    // A catalogue that names people is left as its admin made it.
    save([hoodie, coat]);
    expect(ids()).toEqual([hoodie?.id, 'outfit-coat']);
  });

  it('reads heist settings with the same override and fallback rules', () => {
    const { reader, put } = setup();
    expect(reader.heistSettings()).toEqual(DEFAULT_HEIST_SETTINGS);
    put(HEIST_SETTINGS_KEY, { locksPerVault: 5 });
    expect(reader.heistSettings()).toEqual({ ...DEFAULT_HEIST_SETTINGS, locksPerVault: 5 });
    put(HEIST_SETTINGS_KEY, { locksPerVault: 0 });
    expect(reader.heistSettings()).toEqual(DEFAULT_HEIST_SETTINGS);
  });
});

describe('tutorial settings', () => {
  it('let an admin change one fixed question and keep the others', () => {
    const { reader, put } = setup();
    expect(reader.tutorialSettings()).toEqual(DEFAULT_TUTORIAL_SETTINGS);
    put(TUTORIAL_SETTINGS_KEY, { questions: { gun: 't1-light-loot' } });
    expect(reader.tutorialSettings().questions).toEqual({
      ...DEFAULT_TUTORIAL_SETTINGS.questions,
      gun: 't1-light-loot',
    });
  });
});

describe('combat settings', () => {
  it('are the defaults until an admin stores some', () => {
    expect(setup().reader.combatSettings()).toEqual(DEFAULT_COMBAT_SETTINGS);
  });

  it('retune one gun without losing the others', () => {
    const { reader, put } = setup();
    put(COMBAT_SETTINGS_KEY, {
      headshotMultiplier: 3,
      weapons: { smg: { damage: 15, rpm: 800, range: 30, magSize: 40 } },
    });
    const combat = reader.combatSettings();
    expect(combat.headshotMultiplier).toBe(3);
    expect(combat.weapons.smg).toMatchObject({ damage: 15, magSize: 40, aimZoom: 1 });
    expect(combat.weapons.sniper).toEqual(DEFAULT_COMBAT_SETTINGS.weapons.sniper);
  });

  it('fall back to the defaults when what is stored is broken', () => {
    expect(combatFrom({ weapons: { smg: { damage: -1 } } })).toEqual(DEFAULT_COMBAT_SETTINGS);
    expect(combatFrom('nonsense')).toEqual(DEFAULT_COMBAT_SETTINGS);
  });
});
