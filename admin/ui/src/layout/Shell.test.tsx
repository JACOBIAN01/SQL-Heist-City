import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminUser } from '@heist/shared';
import { App } from '../App';
import { admin, fakeApi, renderWithProviders, teacher } from '../testing/render';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function signedInAs(user: AdminUser) {
  fakeApi({
    'GET /auth/me': () => ({ body: { user } }),
    'GET /questions': () => ({ body: { questions: [] } }),
    'GET /classes': () => ({ body: { classes: [] } }),
  });
  renderWithProviders(<App />);
}

describe('Shell navigation (39.11)', () => {
  it('groups the sections under Teaching, Content and System', async () => {
    signedInAs(admin);
    const teaching = await screen.findByRole('group', { name: 'Teaching' });
    expect(within(teaching).getByRole('link', { name: 'Classes' })).toBeTruthy();
    expect(within(teaching).getByRole('link', { name: 'Briefs to mark' })).toBeTruthy();
    const content = screen.getByRole('group', { name: 'Content' });
    for (const name of ['Questions', 'Pools', 'My heists', 'Concepts', 'Import / Export'])
      expect(within(content).getByRole('link', { name })).toBeTruthy();
    const system = screen.getByRole('group', { name: 'System' });
    for (const name of ['Settings', 'Audit log', 'Users', 'Privacy'])
      expect(within(system).getByRole('link', { name })).toBeTruthy();
  });

  it('keeps the System group for teachers, without the admin-only sections', async () => {
    signedInAs(teacher);
    const system = await screen.findByRole('group', { name: 'System' });
    expect(within(system).getByRole('link', { name: 'Settings' })).toBeTruthy();
    expect(within(system).queryByRole('link', { name: 'Users' })).toBeNull();
    expect(within(system).queryByRole('link', { name: 'Audit log' })).toBeNull();
  });

  it('opens the sidebar from the menu button and closes it when a page is picked', async () => {
    signedInAs(admin);
    const user = userEvent.setup();
    const menu = await screen.findByRole('button', { name: 'Menu' });
    const sidebar = document.getElementById('sidebar') as HTMLElement;
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(sidebar.dataset.open).toBe('false');

    await user.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(sidebar.dataset.open).toBe('true');

    await user.click(screen.getByRole('link', { name: 'Classes' }));
    expect(sidebar.dataset.open).toBe('false');
    expect(menu.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows who is signed in, with their role', async () => {
    signedInAs(teacher);
    expect(await screen.findByText(teacher.email)).toBeTruthy();
    expect(screen.getByText(teacher.role)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });
});
