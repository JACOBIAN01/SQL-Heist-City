import { PROTOCOL_VERSION } from '@heist/shared';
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
});
