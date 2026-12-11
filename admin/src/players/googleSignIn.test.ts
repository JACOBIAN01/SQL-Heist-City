import { afterEach, describe, expect, it } from 'vitest';
import { generateKeyPair } from 'jose';
import { startAdmin } from '../testing/harness';

const TICKET_SECRET = 'ticket-secret-ticket-secret';
const CLIENT_ID = 'saved-client.apps.googleusercontent.com';

let h: Awaited<ReturnType<typeof startAdmin>>;
afterEach(() => h.close());

/** An admin whose Google client is saved on the settings page; the game page is on the same host. */
async function boot(fromEnvironment?: { clientId: string; clientSecret: string }) {
  const { publicKey } = await generateKeyPair('RS256');
  h = await startAdmin({
    google: {
      keys: async () => publicKey,
      oidcOverrides: { authEndpoint: 'http://google.test/auth' },
      ...(fromEnvironment ? { fromEnvironment } : {}),
    },
    playerAuth: {
      ticketSecret: TICKET_SECRET,
      cookieSecret: 'cookie-secret-cookie-secret',
      gameOrigins: ['self'],
      allowedDomains: [],
    },
  });
  return `http://127.0.0.1:${h.client.port}`;
}

const login = (base: string, returnTo = `${base}/play`) =>
  fetch(`${base}/auth/google/login?return=${encodeURIComponent(returnTo)}`, {
    redirect: 'manual',
  });

describe('Google sign-in saved on the settings page', () => {
  it('is off until an admin saves a client, then signs in with it on this host', async () => {
    const base = await boot();
    expect((await login(base)).status).toBe(503);

    await h.loginAs('admin@school.test', 'admin');
    const before = await h.client.get<{ googleSignIn: Record<string, unknown> }>(
      '/api/config/google-sign-in',
    );
    expect(before.body.googleSignIn).toEqual({
      source: 'none',
      clientId: '',
      secretSet: false,
      redirectUri: `${base}/auth/google/callback`,
    });
    const saved = await h.client.put<{ googleSignIn: Record<string, unknown> }>(
      '/api/config/google-sign-in',
      { googleSignIn: { clientId: CLIENT_ID, clientSecret: 'shh-very-secret' } },
    );
    expect(saved.status).toBe(200);
    expect(saved.body.googleSignIn).toMatchObject({
      source: 'settings',
      clientId: CLIENT_ID,
      secretSet: true,
    });
    expect(JSON.stringify(saved.body)).not.toContain('shh-very-secret');

    const res = await login(base);
    expect(res.status).toBe(302);
    const google = new URL(res.headers.get('location') as string);
    expect(google.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(google.searchParams.get('redirect_uri')).toBe(`${base}/auth/google/callback`);
  });

  it('keeps the secret when only the client id changes, and needs one the first time', async () => {
    await boot();
    await h.loginAs('admin@school.test', 'admin');
    const first = await h.client.put('/api/config/google-sign-in', {
      googleSignIn: { clientId: CLIENT_ID },
    });
    expect(first.status).toBe(400);
    await h.client.put('/api/config/google-sign-in', {
      googleSignIn: { clientId: CLIENT_ID, clientSecret: 'one' },
    });
    const renamed = await h.client.put<{ googleSignIn: { clientId: string; secretSet: boolean } }>(
      '/api/config/google-sign-in',
      { googleSignIn: { clientId: 'other-client' } },
    );
    expect(renamed.body.googleSignIn).toMatchObject({ clientId: 'other-client', secretSet: true });
    const off = await h.client.put<{ googleSignIn: { source: string } }>(
      '/api/config/google-sign-in',
      { googleSignIn: { clientId: '' } },
    );
    expect(off.body.googleSignIn.source).toBe('none');
  });

  it('is for admins only, and the audit trail never holds the secret', async () => {
    await boot();
    await h.loginAs('teacher@school.test', 'teacher');
    expect((await h.client.get('/api/config/google-sign-in')).status).toBe(403);
    await h.loginAs('admin@school.test', 'admin');
    await h.client.put('/api/config/google-sign-in', {
      googleSignIn: { clientId: CLIENT_ID, clientSecret: 'shh-very-secret' },
    });
    await h.admin.settled();
    const audit = await h.client.get('/api/audit');
    expect(JSON.stringify(audit.body)).toContain('players.googleSignIn');
    expect(JSON.stringify(audit.body)).not.toContain('shh-very-secret');
  });

  it('cannot be changed when the environment sets the client', async () => {
    await boot({ clientId: 'env-client', clientSecret: 'env-secret' });
    await h.loginAs('admin@school.test', 'admin');
    const view = await h.client.get<{ googleSignIn: { source: string; clientId: string } }>(
      '/api/config/google-sign-in',
    );
    expect(view.body.googleSignIn).toMatchObject({ source: 'environment', clientId: 'env-client' });
    expect(
      (
        await h.client.put('/api/config/google-sign-in', {
          googleSignIn: { clientId: 'x', clientSecret: 'y' },
        })
      ).status,
    ).toBe(409);
  });

  it('with GAME_ORIGINS=self, accepts only its own address as the game page', async () => {
    const base = await boot();
    await h.loginAs('admin@school.test', 'admin');
    await h.client.put('/api/config/google-sign-in', {
      googleSignIn: { clientId: CLIENT_ID, clientSecret: 'one' },
    });
    expect((await login(base, 'https://evil.example/play')).status).toBe(400);
    const own = await fetch(`${base}/auth/player/me`, {
      headers: { origin: base },
    });
    expect(own.headers.get('access-control-allow-origin')).toBe(base);
    const other = await fetch(`${base}/auth/player/me`, {
      headers: { origin: 'https://evil.example' },
    });
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
  });
});
