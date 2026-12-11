import { PROTOCOL_VERSION } from '@heist/shared';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startTestServer, type TestClient } from '../testing/http';
import { createAdminApp } from './app';

let client: TestClient | undefined;
afterEach(() => client?.close());

describe('admin app', () => {
  it('reports health', async () => {
    client = await startTestServer(createAdminApp({ logger: { error: () => {} } }));
    const res = await client.get('/health');
    expect(res).toMatchObject({
      status: 200,
      body: { status: 'ok', service: 'admin', protocolVersion: PROTOCOL_VERSION },
    });
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  });

  it('returns a JSON 404 for unknown API routes', async () => {
    client = await startTestServer(createAdminApp({ logger: { error: () => {} } }));
    expect(await client.get('/api/nope')).toMatchObject({
      status: 404,
      body: { error: { code: 'not_found' } },
    });
  });

  it('serves the UI under /admin, its client routes, and the legal pages', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'admin-ui-'));
    writeFileSync(join(dir, 'index.html'), '<title>Admin</title>');
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'assets', 'app.js'), 'console.log(1)');
    mkdirSync(join(dir, 'legal'));
    writeFileSync(join(dir, 'legal', 'privacy.html'), 'privacy');
    client = await startTestServer(createAdminApp({ logger: { error: () => {} }, uiDistDir: dir }));
    const root = await fetch(`http://127.0.0.1:${client.port}/`, { redirect: 'manual' });
    expect(root.status).toBe(302);
    expect(root.headers.get('location')).toBe('/admin/');
    expect((await client.get('/admin/')).body).toContain('Admin');
    expect((await client.get('/admin/questions/12')).body).toContain('Admin');
    expect((await client.get('/admin/assets/app.js')).body).toContain('console.log');
    expect((await client.get('/legal/privacy.html')).body).toBe('privacy');
    expect((await client.get('/play')).status).toBe(404);
    expect((await client.get('/api/nope')).status).toBe(404);
  });
});
