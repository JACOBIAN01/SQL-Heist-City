import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_CHALLENGE_SETTINGS,
  DEFAULT_PRIVACY_SETTINGS,
  type PrivacySettings,
  type RewardTierEntry,
} from '@heist/shared';
import { GameContent } from '@heist/server/content/GameContent';
import { verifyCode } from '@heist/server/security/CodeHash';
import { startAdmin } from '../testing/harness';

type Harness = Awaited<ReturnType<typeof startAdmin>>;
let h: Harness | undefined;
/** The settings as the game server reads them. */
const gameSettings = async () => {
  if (!h) throw new Error('no admin running');
  return (await GameContent.from(h.db)).settings;
};
afterEach(() => h?.close());

type Rewards = { rewards: RewardTierEntry[] };

describe('settings API', () => {
  it('reads defaults, merges partial updates, and the game reader sees them', async () => {
    h = await startAdmin();
    await h.loginAs('a@school.test', 'admin');
    expect((await h.client.get('/api/config/settings')).body).toEqual({
      challenges: { current: DEFAULT_CHALLENGE_SETTINGS, defaults: DEFAULT_CHALLENGE_SETTINGS },
    });
    const res = await h.client.put('/api/config/settings', { challenges: { lockoutSec: 30 } });
    expect(res.body).toEqual({ challenges: { ...DEFAULT_CHALLENGE_SETTINGS, lockoutSec: 30 } });
    expect((await gameSettings()).challengeSettings().lockoutSec).toBe(30);
  });

  it('rejects invalid values and non-admins', async () => {
    h = await startAdmin();
    await h.loginAs('a@school.test', 'admin');
    expect(
      (await h.client.put('/api/config/settings', { challenges: { lockoutSec: -5 } })).status,
    ).toBe(400);
    h.client.clearCookie();
    await h.loginAs('t@school.test', 'teacher');
    expect((await h.client.get('/api/config/settings')).status).toBe(200);
    expect(
      (await h.client.put('/api/config/settings', { challenges: { lockoutSec: 5 } })).status,
    ).toBe(403);
  });
});

describe('reward map API', () => {
  it('overrides tiers, resets to default, and the game reader sees it', async () => {
    h = await startAdmin();
    await h.loginAs('a@school.test', 'admin');
    const put = await h.client.put<Rewards>('/api/config/reward-map', {
      rewards: [{ key: 'gun:rifle', min: 2, max: 3 }],
    });
    expect(put.body.rewards.find((r) => r.key === 'gun:rifle')).toEqual({
      key: 'gun:rifle',
      min: 2,
      max: 3,
      isDefault: false,
    });
    expect((await gameSettings()).rewardTiers('gun:rifle')).toEqual({ min: 2, max: 3 });

    const reset = await h.client.put<Rewards>('/api/config/reward-map', {
      rewards: [{ key: 'gun:rifle', min: 4, max: 4 }],
    });
    expect(reset.body.rewards.find((r) => r.key === 'gun:rifle')?.isDefault).toBe(true);
  });

  it('rejects unknown rewards and inverted ranges', async () => {
    h = await startAdmin();
    await h.loginAs('a@school.test', 'admin');
    expect(
      (
        await h.client.put('/api/config/reward-map', {
          rewards: [{ key: 'gun:laser', min: 1, max: 1 }],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await h.client.put('/api/config/reward-map', {
          rewards: [{ key: 'gun:rifle', min: 4, max: 2 }],
        })
      ).status,
    ).toBe(400);
  });

  it('records settings changes in the audit log', async () => {
    h = await startAdmin();
    await h.loginAs('a@school.test', 'admin');
    await h.client.put('/api/config/settings', { challenges: { ttlSec: 120 } });
    await h.admin.settled();
    const audit = await h.client.get<{ entries: { entity: string; entityId: string }[] }>(
      '/api/audit?entity=settings',
    );
    expect(audit.body.entries[0]).toMatchObject({ entity: 'settings', entityId: 'challenges' });
  });
});

describe('name rules, privacy and story settings API', () => {
  it('merges a nested change, keeps the rest, refuses invalid values and audits it', async () => {
    h = await startAdmin();
    await h.loginAs('a@school.test', 'admin');
    const got = await h.client.get<{ privacy: { current: PrivacySettings } }>(
      '/api/config/privacy',
    );
    expect(got.body.privacy.current).toEqual(DEFAULT_PRIVACY_SETTINGS);
    const res = await h.client.put<{ privacy: PrivacySettings }>('/api/config/privacy', {
      privacy: { inactiveAccountDays: 30 },
    });
    expect(res.status).toBe(200);
    expect(res.body.privacy).toEqual({ ...DEFAULT_PRIVACY_SETTINGS, inactiveAccountDays: 30 });
    expect(
      (await h.client.put('/api/config/privacy', { privacy: { inactiveAccountDays: -5 } })).status,
    ).toBe(400);
    await h.admin.settled();
    const audit = await h.client.get<{ entries: { entity: string; entityId: string }[] }>(
      '/api/audit',
    );
    expect(audit.body.entries[0]).toMatchObject({ entity: 'settings', entityId: 'privacy' });
  });

  it('lets teachers read but not write', async () => {
    h = await startAdmin();
    await h.loginAs('t@school.test', 'teacher');
    expect((await h.client.get('/api/config/story')).status).toBe(200);
    expect((await h.client.put('/api/config/names', { names: {} })).status).toBe(403);
  });

  it('no longer offers the fixed sections', async () => {
    h = await startAdmin();
    await h.loginAs('a@school.test', 'admin');
    for (const name of ['heist', 'vehicles', 'atmosphere', 'city', 'combat', 'tutorial'])
      expect((await h.client.get(`/api/config/${name}`)).status, name).toBe(404);
  });
});

describe('game modes settings API (28.1)', () => {
  it('saves a mode an admin made up, the game reader sees it, and broken lists are refused', async () => {
    h = await startAdmin();
    await h.loginAs('a@school.test', 'admin');
    const classic = { id: 'classic', name: 'Classic heist' };
    const marathon = {
      id: 'marathon',
      name: 'Marathon',
      heist: { roundMinutes: 40 },
      bankLimit: 2,
    };
    const ok = await h.client.put('/api/config/modes', { modes: { modes: [classic, marathon] } });
    expect(ok.status).toBe(200);
    const seen = (await gameSettings()).modesSettings();
    expect(seen.modes.map((m) => m.id)).toEqual(['classic', 'marathon']);
    expect(seen.modes[1]).toMatchObject({
      heist: { roundMinutes: 40 },
      bankLimit: 2,
      kind: 'heist',
    });
    for (const bad of [
      [marathon], // no classic
      [classic, { ...marathon, heist: { notASetting: 1 } }],
      [classic, { ...marathon, heist: { locksPerVault: 99 } }],
      [classic, classic],
    ])
      expect((await h.client.put('/api/config/modes', { modes: { modes: bad } })).status).toBe(400);
    // The refused saves changed nothing.
    expect((await gameSettings()).modesSettings().modes.map((m) => m.id)).toEqual([
      'classic',
      'marathon',
    ]);
  });
});

describe('cheat code settings API (37.1)', () => {
  type View = { scope: string; combo: string[]; codeSet: boolean; codeHash?: string };

  it('is off with no code by default, and the admin never gets the hash back', async () => {
    h = await startAdmin();
    await h.loginAs('a@school.test', 'admin');
    const first = await h.client.get<{ cheat: { current: View } }>('/api/config/cheat');
    expect(first.body.cheat.current).toMatchObject({ scope: 'off', codeSet: false });
    const set = await h.client.put<{ cheat: View }>('/api/config/cheat', {
      cheat: { newCode: 'a-secret-code', scope: 'dev' },
    });
    expect(set.body.cheat).toMatchObject({ scope: 'dev', codeSet: true });
    expect(JSON.stringify(set.body)).not.toContain('a-secret-code');
    expect(set.body.cheat.codeHash).toBeUndefined();
    const stored = (await gameSettings()).cheatSettings();
    expect(stored.codeHash).toMatch(/^scrypt\$/);
    expect(stored.codeHash).not.toContain('a-secret-code');
    expect(await verifyCode('a-secret-code', stored.codeHash)).toBe(true);
    expect(await verifyCode('wrong-code', stored.codeHash)).toBe(false);
  });

  it('keeps the code when other settings change, and ignores a planted hash', async () => {
    h = await startAdmin();
    await h.loginAs('a@school.test', 'admin');
    await h.client.put('/api/config/cheat', { cheat: { newCode: 'first-code-1', scope: 'all' } });
    const hash = (await gameSettings()).cheatSettings().codeHash;
    await h.client.put('/api/config/cheat', {
      cheat: { combo: ['KeyA', 'KeyB'], codeHash: 'scrypt$1$1$1$AA$AA' },
    });
    const after = (await gameSettings()).cheatSettings();
    expect(after.codeHash).toBe(hash);
    expect(after.combo).toEqual(['KeyA', 'KeyB']);
  });

  it('refuses a short code, a one-key combination, and switching on without a code', async () => {
    h = await startAdmin();
    await h.loginAs('a@school.test', 'admin');
    const client = h.client;
    const put = (cheat: object) => client.put('/api/config/cheat', { cheat });
    expect((await put({ newCode: 'abc' })).status).toBe(400);
    expect((await put({ combo: ['KeyA'] })).status).toBe(400);
    expect((await put({ scope: 'all' })).status).toBe(400);
  });

  it('is for admins only, and the audit trail never holds the code or its hash', async () => {
    h = await startAdmin();
    await h.loginAs('a@school.test', 'admin');
    await h.client.put('/api/config/cheat', { cheat: { newCode: 'audit-me-not', scope: 'dev' } });
    await h.admin.settled();
    const audit = await h.client.get('/api/audit?entity=settings');
    const text = JSON.stringify(audit.body);
    expect(text).toContain('cheat');
    expect(text).not.toContain('audit-me-not');
    expect(text).not.toContain('scrypt$');
    h.client.clearCookie();
    await h.loginAs('t@school.test', 'teacher');
    expect((await h.client.get('/api/config/cheat')).status).toBe(403);
    expect((await h.client.put('/api/config/cheat', { cheat: { scope: 'off' } })).status).toBe(403);
  });
});
