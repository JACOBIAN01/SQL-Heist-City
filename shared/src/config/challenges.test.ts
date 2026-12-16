import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CHALLENGE_SETTINGS,
  DEFAULT_REWARD_TIERS,
  challengeSettingsSchema,
  kindsFor,
  tierRangeSchema,
  vaultLockTier,
} from './challenges';

describe('challenge config', () => {
  it('has the documented defaults', () => {
    expect(DEFAULT_CHALLENGE_SETTINGS).toMatchObject({ lockoutSec: 10, ttlSec: 300 });
    expect(DEFAULT_REWARD_TIERS['gun:sniper']).toEqual({ min: 5, max: 5 });
  });

  it('merges partial overrides with defaults', () => {
    expect(challengeSettingsSchema.parse({ lockoutSec: 5 })).toEqual({
      ...DEFAULT_CHALLENGE_SETTINGS,
      lockoutSec: 5,
    });
  });

  it('rejects inverted tier ranges', () => {
    expect(tierRangeSchema.safeParse({ min: 4, max: 2 }).success).toBe(false);
  });

  it('computes vault lock tiers capped at 5', () => {
    expect([1, 2, 3].map((k) => vaultLockTier(1, k).min)).toEqual([1, 2, 3]);
    expect([1, 2, 3].map((k) => vaultLockTier(4, k).min)).toEqual([4, 5, 5]);
  });
});

describe('kindsFor: Python only where a teacher releases it (52.7)', () => {
  const S = DEFAULT_CHALLENGE_SETTINGS;

  it('leaves coding questions out of open play, and keeps every SQL kind', () => {
    const kinds = kindsFor(S, 'heal:small');
    expect(kinds.has('code')).toBe(false);
    expect(kinds.has('write')).toBe(true);
    expect(kinds.has('fix')).toBe(true);
  });

  it('lets a class ask a released coding question for an ordinary reward', () => {
    expect(kindsFor(S, 'vault:bank-1:lock-1', { released: true }).has('code')).toBe(true);
    expect(kindsFor(S, 'heal:small', { released: true }).has('write')).toBe(true);
  });

  it('keeps a reward with kinds of its own as it is, released or not', () => {
    expect([...kindsFor(S, 'inside:1', { released: true })]).toEqual(['fix']);
    expect([...kindsFor(S, 'brief:plan', { released: true })]).toEqual(['brief']);
  });

  it('still lets a school put Python into open play', () => {
    const school = challengeSettingsSchema.parse({ taskKinds: { '*': ['write', 'code'] } });
    expect(kindsFor(school, 'gun:pistol').has('code')).toBe(true);
  });
});
