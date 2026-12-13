import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountApi, WhoAmI } from '../../net/account';
import { I18n } from '../../i18n/I18n';
import { MainMenu, type MenuOptions } from './MainMenu';

const ana = {
  id: 1,
  displayName: 'Ana Silva',
  email: 'ana@school.edu',
  schoolDomain: 'school.edu',
  ageStatus: 'ok' as const,
};

function menu(who: WhoAmI, over: Partial<MenuOptions> = {}) {
  const signOut = vi.fn(async () => {});
  const account: AccountApi = {
    me: async () => who,
    ticket: async () => undefined,
    signOut,
    rename: async () => ({ error: 'no' }),
    joinClass: vi.fn(async (code: string) =>
      code === 'GOOD22' ? { id: 5, name: '9B SQL' } : { error: 'No class has that code.' },
    ),
    exportData: async () => '{"data":1}',
    deleteAccount: vi.fn(async () => true),
    loadSettings: async () => undefined,
    loadProfile: async () => undefined,
    saveSettings: async () => {},
    declareAge: vi.fn(async (year: number) =>
      year > 2015
        ? { error: 'You need to be 13 or older to play.', tooYoung: true }
        : { ...ana, ageStatus: 'ok' as const },
    ),
    signInUrl: (to) => `https://acct.test/login?return=${to}`,
    devSignInUrl: (n, to) => `https://acct.test/dev?name=${n}&return=${to}`,
  };
  const go = vi.fn();
  const navigate = vi.fn();
  const m = new MainMenu({
    account,
    go,
    navigate,
    returnTo: 'http://game/',
    allowUnsigned: false,
    ...over,
  });
  return { m, go, navigate, signOut };
}
const buttons = (m: MainMenu) => [...m.root.querySelectorAll('button')].map((b) => b.textContent);
const press = (m: MainMenu, label: string) =>
  [...m.root.querySelectorAll('button')].find((b) => b.textContent === label)?.click();

afterEach(() => document.body.replaceChildren());

describe('MainMenu', () => {
  it('offers Google sign-in when signed out, and nothing that reaches a match', async () => {
    const { m, navigate } = menu({ state: 'signed_out' });
    await m.show();
    expect(buttons(m)).toEqual(['Sign in with Google']);
    press(m, 'Sign in with Google');
    expect(navigate).toHaveBeenCalledWith('https://acct.test/login?return=http://game/');
  });

  it('shows who is signed in and lets them play or take the tutorial', async () => {
    const { m, go } = menu({ state: 'signed_in', player: ana });
    await m.show();
    expect(m.root.textContent).toContain('Ana Silva');
    expect(buttons(m)).toEqual([
      'Save name',
      'Join class',
      'Play (open match)',
      'Tutorial',
      'Practice SQL (solo)',
      'Settings',
      'Download my data',
      'Delete my account',
      'Sign out',
    ]);
    press(m, 'Play (open match)');
    press(m, 'Tutorial');
    expect(go.mock.calls).toEqual([['play'], ['tutorial']]);
    expect(m.root.querySelector('button[disabled]')?.textContent).toBe('Settings');
  });

  it('renames the player and shows why a name was refused', async () => {
    const rename = vi
      .fn()
      .mockResolvedValueOnce({ error: 'That name is not allowed.' })
      .mockResolvedValueOnce({ ...ana, displayName: 'Agent Ana' });
    const { m } = menu({ state: 'signed_in', player: ana }, {});
    (m as unknown as { options: { account: AccountApi } }).options.account.rename = rename;
    await m.show();
    const input = m.root.querySelector('input') as HTMLInputElement;
    expect(input.value).toBe('Ana Silva');
    input.value = 'bad';
    press(m, 'Save name');
    await Promise.resolve();
    await Promise.resolve();
    expect(rename).toHaveBeenCalledWith('bad');
    expect(m.root.textContent).toContain('That name is not allowed.');
    press(m, 'Save name');
    await Promise.resolve();
    await Promise.resolve();
    expect(input.value).toBe('Agent Ana');
  });

  it('saves the player’s data as a file', async () => {
    const saveFile = vi.fn();
    const { m } = menu({ state: 'signed_in', player: ana }, { saveFile });
    await m.show();
    press(m, 'Download my data');
    await Promise.resolve();
    await Promise.resolve();
    expect(saveFile).toHaveBeenCalledWith('my-heist-data.json', '{"data":1}');
  });

  it('deletes the account only after the player confirms', async () => {
    const no = menu({ state: 'signed_in', player: ana }, { confirm: () => false });
    await no.m.show();
    press(no.m, 'Delete my account');
    await Promise.resolve();
    expect(buttons(no.m)).toContain('Play (open match)');
    const yes = menu({ state: 'signed_in', player: ana }, { confirm: () => true });
    await yes.m.show();
    press(yes.m, 'Delete my account');
    await new Promise((r) => setTimeout(r, 0));
    expect(buttons(yes.m)).toEqual(['Sign in with Google']);
  });

  it('signs out and returns to the sign-in screen', async () => {
    const { m, signOut } = menu({ state: 'signed_in', player: ana });
    await m.show();
    press(m, 'Sign out');
    await Promise.resolve();
    await Promise.resolve();
    expect(signOut).toHaveBeenCalled();
    expect(buttons(m)).toEqual(['Sign in with Google']);
  });

  it('offers a made-up sign-in only when the page asks for it (development)', async () => {
    const off = menu({ state: 'signed_out' });
    await off.m.show();
    expect(buttons(off.m)).not.toContain('Dev sign-in');
    const on = menu(
      { state: 'signed_out' },
      { devSignInUrl: (n, to) => `https://acct.test/dev?name=${n}&return=${to}` },
    );
    await on.m.show();
    (on.m.root.querySelector('input') as HTMLInputElement).value = 'Tester';
    press(on.m, 'Dev sign-in');
    expect(on.navigate).toHaveBeenCalledWith(
      'https://acct.test/dev?name=Tester&return=http://game/',
    );
  });

  it('says so when the account service is down, and allows unsigned play only in development', async () => {
    const prod = menu({ state: 'unavailable' });
    await prod.m.show();
    expect(prod.m.root.textContent).toContain('not reachable');
    expect(buttons(prod.m)).toEqual([]);
    const dev = menu({ state: 'unavailable' }, { allowUnsigned: true });
    await dev.m.show();
    expect(buttons(dev.m)).toEqual(['Play without signing in (development)', 'Tutorial']);
  });

  it('explains a failed sign-in in plain words, and shows text as text', async () => {
    const { m } = menu({ state: 'signed_out' }, { signInError: 'domain_not_allowed' });
    await m.show();
    expect(m.root.querySelector('.menu-error')?.textContent).toContain('allowed school');
    const evil = menu({
      state: 'signed_in',
      player: { ...ana, displayName: '<img src=x onerror=alert(1)>' },
    });
    await evil.m.show();
    expect(evil.m.root.querySelector('img')).toBeNull();
  });
});

describe('joining a class from the menu', () => {
  const type = (m: MainMenu, code: string) => {
    (m.root.querySelector('input[aria-label="Class code"]') as HTMLInputElement).value = code;
  };

  it('explains a wrong code', async () => {
    const { m } = menu({ state: 'signed_in', player: ana });
    await m.show();
    type(m, 'NOPE');
    press(m, 'Join class');
    await new Promise((r) => setTimeout(r, 0));
    expect(m.root.textContent).toContain('No class has that code.');
  });

  it('waits for the teacher, then goes into the room once it is live', async () => {
    const statuses = [
      { state: 'waiting' as const },
      { state: 'waiting' as const },
      { state: 'live' as const, port: 9001, players: 3, maxPlayers: 100 },
    ];
    const roomStatus = vi.fn(async () => statuses.shift() ?? { state: 'waiting' as const });
    const goClass = vi.fn();
    const { m } = menu({ state: 'signed_in', player: ana }, { roomStatus, goClass, pollMs: 5 });
    await m.show();
    type(m, 'GOOD22');
    press(m, 'Join class');
    await new Promise((r) => setTimeout(r, 0));
    expect(m.root.textContent).toContain('9B SQL');
    expect(m.root.textContent).toContain('Waiting for your teacher');
    await new Promise((r) => setTimeout(r, 60));
    expect(goClass).toHaveBeenCalledWith(5);
    expect(roomStatus).toHaveBeenCalledTimes(3);
  });

  it('offers the pre- and post-test from the waiting room', async () => {
    const goAssess = vi.fn();
    const { m } = menu(
      { state: 'signed_in', player: ana },
      { roomStatus: async () => ({ state: 'waiting' as const }), goAssess, pollMs: 50 },
    );
    await m.show();
    type(m, 'GOOD22');
    press(m, 'Join class');
    await new Promise((r) => setTimeout(r, 0));
    press(m, 'Take the post-test');
    expect(goAssess).toHaveBeenCalledWith(5, 'post');
    press(m, 'Leave');
  });

  it('lets the student leave the waiting room, and stops looking', async () => {
    const roomStatus = vi.fn(async () => ({ state: 'waiting' as const }));
    const { m } = menu({ state: 'signed_in', player: ana }, { roomStatus, pollMs: 5 });
    await m.show();
    type(m, 'GOOD22');
    press(m, 'Join class');
    await new Promise((r) => setTimeout(r, 20));
    press(m, 'Leave');
    const calls = roomStatus.mock.calls.length;
    await new Promise((r) => setTimeout(r, 40));
    expect(roomStatus.mock.calls.length).toBe(calls);
    expect(buttons(m)).toContain('Join class');
  });

  it('asks how old a new player is before anything else, and lets in someone old enough (21.7)', async () => {
    const { m } = menu({ state: 'signed_in', player: { ...ana, ageStatus: 'unknown' } });
    await m.show();
    expect(buttons(m)).toEqual(['Continue', 'Sign out']);
    // No way into a match yet.
    expect(m.root.textContent).not.toContain('Play');
    const year = m.root.querySelector('select') as HTMLSelectElement;
    press(m, 'Continue');
    expect(m.root.textContent).toContain('Choose the year you were born.');
    year.value = '2008';
    press(m, 'Continue');
    await new Promise((r) => setTimeout(r, 0));
    expect(buttons(m)).toContain('Tutorial');
  });

  it('turns away someone too young, leaving only a way out of the account', async () => {
    const { m } = menu({ state: 'signed_in', player: { ...ana, ageStatus: 'unknown' } });
    await m.show();
    const year = m.root.querySelector('select') as HTMLSelectElement;
    year.value = '2020';
    press(m, 'Continue');
    await new Promise((r) => setTimeout(r, 0));
    expect(m.root.textContent).toContain('not old enough');
    expect(buttons(m)).toEqual(['Delete my account', 'Sign out']);
  });

  it('opens the settings panel from its button, and redraws in the language picked (22.7)', async () => {
    const openSettings = vi.fn();
    const i18n = new I18n('en');
    const { m } = menu({ state: 'signed_in', player: ana }, { openSettings, i18n });
    await m.show();
    press(m, 'Settings');
    expect(openSettings).toHaveBeenCalled();
    i18n.setLocale('hi');
    expect(buttons(m)).toContain('साइन आउट');
    expect(buttons(m)).toContain('मेरा डेटा डाउनलोड करें');
  });

  it('has a My profile button only when it can open one (26.9)', async () => {
    const openProfile = vi.fn();
    const withIt = menu({ state: 'signed_in', player: ana }, { openProfile });
    await withIt.m.show();
    press(withIt.m, 'My profile');
    expect(openProfile).toHaveBeenCalled();
    document.body.replaceChildren();
    const without = menu({ state: 'signed_in', player: ana });
    await without.m.show();
    expect(buttons(without.m)).not.toContain('My profile');
  });
});

describe('MainMenu: a weak computer', () => {
  const note = (m: MainMenu) => m.root.querySelector('[data-role="computer-note"]')?.textContent;

  it('is warned about beside Practice, and can still play', async () => {
    const { m, go } = menu({ state: 'signed_in', player: ana } as WhoAmI, {
      computer: 'no-graphics',
    });
    await m.show();
    expect(note(m)).toMatch(/graphics chip/);
    press(m, 'Play (open match)');
    expect(go).toHaveBeenCalled();
  });

  it('is not mentioned when the computer is fine', async () => {
    const { m } = menu({ state: 'signed_in', player: ana } as WhoAmI, { computer: 'ok' });
    await m.show();
    expect(note(m)).toBeUndefined();
  });
});
