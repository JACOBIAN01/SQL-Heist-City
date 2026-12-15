import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminUser } from '@heist/shared';
import { App } from '../App';
import { admin, fakeApi, renderWithProviders, teacher } from '../testing/render';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

function signedInAs(user: AdminUser, waiting = 0) {
  fakeApi({
    'GET /auth/me': () => ({ body: { user } }),
    'GET /questions': () => ({ body: { questions: [] } }),
    'GET /classes': () => ({ body: { classes: [] } }),
    'GET /briefs': () => ({
      body: { briefs: Array.from({ length: waiting }, (_, i) => ({ id: String(i) })) },
    }),
    'POST /auth/logout': () => ({ status: 204 }),
  });
  renderWithProviders(<App />);
}

describe('Top navigation (50.1)', () => {
  it('gives a teacher five places, and an admin a sixth for the school', async () => {
    signedInAs(teacher);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Home', 'Classes', 'Questions', 'Marking', 'Library']);
    cleanup();
    signedInAs(admin);
    const adminNav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(adminNav).getByRole('link', { name: 'School' })).toBeTruthy();
  });

  it('counts the briefs waiting beside Marking', async () => {
    signedInAs(teacher, 3);
    expect(await screen.findByLabelText('3 waiting')).toBeTruthy();
  });

  it('opens the places from the menu button on a narrow screen and closes them on a pick', async () => {
    signedInAs(admin);
    const user = userEvent.setup();
    const menu = await screen.findByRole('button', { name: 'Menu' });
    const nav = document.getElementById('primary-nav') as HTMLElement;
    expect(nav.dataset.open).toBe('false');
    await user.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(nav.dataset.open).toBe('true');
    await user.click(within(nav).getByRole('link', { name: 'Classes' }));
    expect(nav.dataset.open).toBe('false');
  });

  it('shows who is signed in, the theme and sign-out behind the account button', async () => {
    signedInAs(teacher);
    const user = userEvent.setup();
    expect(screen.queryByText(teacher.email)).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Account' }));
    expect(screen.getByText(teacher.email)).toBeTruthy();
    expect(screen.getAllByText('Teacher').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });
});
