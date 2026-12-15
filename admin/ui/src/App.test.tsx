import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { admin, fakeApi, renderWithProviders, teacher } from './testing/render';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('App shell', () => {
  it('shows the login form when logged out, then the console after signing in', async () => {
    const calls = fakeApi({
      'GET /auth/me': () => ({
        status: 401,
        body: { error: { code: 'unauthorized', message: 'Please log in' } },
      }),
      'POST /auth/login': () => ({ body: { user: teacher } }),
      'GET /questions': () => ({ body: { questions: [] } }),
      'GET /classes': () => ({ body: { classes: [] } }),
      'GET /briefs': () => ({ body: { briefs: [] } }),
    });
    renderWithProviders(<App />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email'), 't@school.test');
    await user.type(screen.getByLabelText('Password'), 'secret-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Hi T' })).toBeTruthy();
    expect(calls.find((c) => c.path === '/auth/login')?.body).toEqual({
      email: 't@school.test',
      password: 'secret-password',
    });
  });

  it('shows the login error message', async () => {
    fakeApi({
      'GET /auth/me': () => ({ status: 401, body: {} }),
      'POST /auth/login': () => ({
        status: 401,
        body: { error: { code: 'invalid_credentials', message: 'Wrong email or password' } },
      }),
    });
    renderWithProviders(<App />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email'), 't@school.test');
    await user.type(screen.getByLabelText('Password'), 'x');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Wrong email or password');
  });

  it('hides the school pages from teachers', async () => {
    fakeApi({
      'GET /auth/me': () => ({ body: { user: teacher } }),
      'GET /questions': () => ({ body: { questions: [] } }),
      'GET /classes': () => ({ body: { classes: [] } }),
      'GET /briefs': () => ({ body: { briefs: [] } }),
    });
    renderWithProviders(<App />, '/school/users');
    expect(await screen.findByRole('link', { name: 'Questions' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'School' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'This page does not exist' })).toBeTruthy();
  });

  it('shows the school pages to admins, and old addresses lead to them', async () => {
    fakeApi({
      'GET /auth/me': () => ({ body: { user: admin } }),
      'GET /questions': () => ({ body: { questions: [] } }),
      'GET /classes': () => ({ body: { classes: [] } }),
      'GET /briefs': () => ({ body: { briefs: [] } }),
      'GET /users': () => ({ body: { users: [] } }),
    });
    renderWithProviders(<App />, '/users');
    expect(await screen.findByRole('link', { name: 'School' })).toBeTruthy();
    const tabs = await screen.findByRole('navigation', { name: 'School' });
    expect(within(tabs).getByRole('link', { name: 'People' }).className).toContain('active');
  });
});
