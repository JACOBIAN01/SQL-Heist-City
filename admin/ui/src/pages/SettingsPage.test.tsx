import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  DEFAULT_CHALLENGE_SETTINGS,
  DEFAULT_CHEAT_SETTINGS,
  cheatAdminView,
  DEFAULT_NAME_RULES,
  DEFAULT_PRIVACY_SETTINGS,
  DEFAULT_REWARD_TIERS,
} from '@heist/shared';
import { admin, fakeApi, renderWithProviders, teacher } from '../testing/render';
import { SettingsPage } from './SettingsPage';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Settings come in three groups (50.5); a test opens the one it needs. */
async function openGroup(name: 'Gameplay' | 'Students' | 'Sign-in and security') {
  await userEvent.setup().click(await screen.findByRole('tab', { name }));
}

const rewards = Object.entries(DEFAULT_REWARD_TIERS).map(([key, t]) => ({
  key,
  ...t,
  isDefault: true,
}));

const cheatView = { ...cheatAdminView(DEFAULT_CHEAT_SETTINGS) };

function api(user: typeof admin | typeof teacher) {
  return fakeApi({
    'GET /auth/me': () => ({ body: { user } }),
    'GET /config/settings': () => ({
      body: {
        challenges: { current: DEFAULT_CHALLENGE_SETTINGS, defaults: DEFAULT_CHALLENGE_SETTINGS },
      },
    }),
    'GET /config/reward-map': () => ({ body: { rewards } }),
    'GET /config/names': () => ({
      body: { names: { current: DEFAULT_NAME_RULES, defaults: DEFAULT_NAME_RULES } },
    }),
    'PUT /config/names': (b) => ({ body: b }),
    'GET /config/privacy': () => ({
      body: { privacy: { current: DEFAULT_PRIVACY_SETTINGS, defaults: DEFAULT_PRIVACY_SETTINGS } },
    }),
    'PUT /config/privacy': (b) => ({ body: b }),
    'GET /config/cheat': () => ({
      body: { cheat: { current: cheatView, defaults: cheatView } },
    }),
    'PUT /config/cheat': (b) => ({ body: b }),
    'GET /config/google-sign-in': () => ({
      body: {
        googleSignIn: {
          source: 'none',
          clientId: '',
          secretSet: false,
          redirectUri: 'https://heist.test/auth/google/callback',
        },
      },
    }),
    'PUT /config/google-sign-in': () => ({
      body: {
        googleSignIn: {
          source: 'settings',
          clientId: 'abc.apps.googleusercontent.com',
          secretSet: true,
          redirectUri: 'https://heist.test/auth/google/callback',
        },
      },
    }),
    'PUT /config/settings': (b) => ({ body: b }),
    'PUT /config/reward-map': (b) => ({ body: b }),
  });
}

describe('SettingsPage', () => {
  it('admins edit and save challenge rules and reward tiers', async () => {
    const calls = api(admin);
    renderWithProviders(<SettingsPage />);
    const user = userEvent.setup();
    const lockout = await screen.findByLabelText(/Lockout after a wrong answer/);
    await user.clear(lockout);
    await user.type(lockout, '15');
    await user.selectOptions(screen.getByLabelText(/How hint costs are charged/), 'absolute');
    await user.click(screen.getByRole('button', { name: 'Save rules' }));
    await user.selectOptions(await screen.findByLabelText('gun:rifle min'), '2');
    await user.click(screen.getByRole('button', { name: 'Save tiers' }));

    await screen.findAllByText('Saved ✓');
    const settingsPut = calls.find((c) => c.method === 'PUT' && c.path === '/config/settings');
    expect(settingsPut?.body).toMatchObject({
      challenges: { lockoutSec: 15, hintCostMode: 'absolute' },
    });
    const rewardsPut = calls.find((c) => c.path === '/config/reward-map' && c.method === 'PUT');
    expect(
      (rewardsPut?.body as { rewards: { key: string; min: number }[] }).rewards,
    ).toContainEqual({
      key: 'gun:rifle',
      min: 2,
      max: 4,
    });
  });

  it('admins change one privacy number and send only what changed', async () => {
    const calls = api(admin);
    renderWithProviders(<SettingsPage />);
    await openGroup('Students');
    const user = userEvent.setup();
    const days = await screen.findByLabelText('privacy inactiveAccountDays');
    await user.clear(days);
    await user.type(days, '30');
    await user.click(screen.getByRole('button', { name: 'Save privacy' }));
    await screen.findByText('Saved ✓');
    const put = calls.find((c) => c.method === 'PUT' && c.path === '/config/privacy');
    expect(put?.body).toEqual({ privacy: { inactiveAccountDays: 30 } });
  });

  it('admins edit the blocked words, one per line', async () => {
    const calls = api(admin);
    renderWithProviders(<SettingsPage />);
    await openGroup('Students');
    const user = userEvent.setup();
    const box = await screen.findByLabelText('Blocked words');
    await user.clear(box);
    await user.type(box, 'banana{enter}split');
    await user.click(screen.getByRole('button', { name: 'Save names' }));
    await screen.findByText('Saved ✓');
    const put = calls.find((c) => c.method === 'PUT' && c.path === '/config/names');
    expect(put?.body).toEqual({
      names: { blocked: ['banana', 'split'], allowed: DEFAULT_NAME_RULES.allowed },
    });
  });

  it('teachers see values read-only', async () => {
    api(teacher);
    renderWithProviders(<SettingsPage />);
    expect(
      ((await screen.findByLabelText(/Lockout after a wrong answer/)) as HTMLInputElement).disabled,
    ).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save rules' })).toBeNull();
    await openGroup('Students');
    expect(
      ((await screen.findByLabelText('privacy inactiveAccountDays')) as HTMLInputElement).disabled,
    ).toBe(true);
  });

  it('admins set a cheat code and scope; the code is sent once and never shown', async () => {
    const calls = api(admin);
    renderWithProviders(<SettingsPage />);
    await openGroup('Sign-in and security');
    const user = userEvent.setup();
    const code = await screen.findByLabelText('New cheat code');
    expect((code as HTMLInputElement).type).toBe('password');
    await user.type(code, 'my-new-code');
    await user.selectOptions(screen.getByLabelText('Cheat scope'), 'dev');
    await user.click(screen.getByRole('button', { name: 'Save cheat settings' }));
    await screen.findAllByText('Saved ✓');
    const put = calls.find((c) => c.method === 'PUT' && c.path === '/config/cheat');
    expect(put?.body).toMatchObject({ cheat: { scope: 'dev', newCode: 'my-new-code' } });
    expect(JSON.stringify(put?.body)).not.toContain('codeHash');
    expect(((await screen.findByLabelText('New cheat code')) as HTMLInputElement).value).toBe('');
  });

  it('admins paste a Google client; the secret is sent once and the field is cleared', async () => {
    const calls = api(admin);
    renderWithProviders(<SettingsPage />);
    await openGroup('Sign-in and security');
    const user = userEvent.setup();
    expect(((await screen.findByLabelText('Redirect URI')) as HTMLInputElement).value).toBe(
      'https://heist.test/auth/google/callback',
    );
    await user.type(screen.getByLabelText('Google client ID'), 'abc.apps.googleusercontent.com');
    await user.type(screen.getByLabelText('Google client secret'), 'top-secret');
    await user.click(screen.getByRole('button', { name: 'Save Google sign-in' }));
    await waitFor(() =>
      expect(
        calls.find((c) => c.path === '/config/google-sign-in' && c.method === 'PUT'),
      ).toBeTruthy(),
    );
    const put = calls.find((c) => c.path === '/config/google-sign-in' && c.method === 'PUT');
    expect(put?.body).toEqual({
      googleSignIn: { clientId: 'abc.apps.googleusercontent.com', clientSecret: 'top-secret' },
    });
    expect((screen.getByLabelText('Google client secret') as HTMLInputElement).value).toBe('');
  });

  it('teachers do not see the cheat card at all', async () => {
    api(teacher);
    renderWithProviders(<SettingsPage />);
    await screen.findByLabelText(/Lockout after a wrong answer/);
    expect(screen.queryByText('Cheat code')).toBeNull();
  });

  it('opens on gameplay and shows one group at a time (50.5)', async () => {
    api(admin);
    renderWithProviders(<SettingsPage />);
    expect(await screen.findByLabelText(/Lockout after a wrong answer/)).toBeTruthy();
    expect(screen.queryByLabelText('New cheat code')).toBeNull();
    await openGroup('Sign-in and security');
    expect(await screen.findByLabelText('New cheat code')).toBeTruthy();
    expect(screen.queryByLabelText(/Lockout after a wrong answer/)).toBeNull();
  });
});
