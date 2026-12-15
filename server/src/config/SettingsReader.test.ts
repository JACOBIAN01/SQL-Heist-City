import { describe, expect, it } from 'vitest';
import { DEFAULT_CHALLENGE_SETTINGS, type TierRange } from '@heist/shared';
import { CHALLENGE_SETTINGS_KEY, StoredSettings } from './SettingsReader';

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
});
