import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { createOneAddressProxy, visitorScheme } from './OneAddressProxy';
import { partFor } from './routes';

describe('partFor', () => {
  it('splits paths as the ingress does, with the admin under /api and /admin', () => {
    expect(partFor('/ws')).toBe('game');
    expect(partFor('/lobby?x=1')).toBe('game');
    expect(partFor('/at/abc')).toBe('game');
    expect(partFor('/class/7')).toBe('game');
    expect(partFor('/client-error')).toBe('game');
    expect(partFor('/auth/google/login?return=x')).toBe('admin');
    expect(partFor('/api/questions')).toBe('admin');
    expect(partFor('/admin')).toBe('admin');
    expect(partFor('/admin/settings')).toBe('admin');
    expect(partFor('/')).toBe('web');
    expect(partFor('/assets/main.js')).toBe('web');
    expect(partFor('/wsx')).toBe('web');
    expect(partFor('/administrator')).toBe('web');
    expect(partFor('/legal/privacy.html')).toBe('web');
  });
});

describe('visitorScheme', () => {
  it('is https on a public name, even when the platform in front says http', () => {
    expect(visitorScheme('heist.school.org', 'http', false)).toBe('https');
    expect(visitorScheme('heist.school.org:443', undefined, false)).toBe('https');
  });
  it('is what it was on this computer or a bare address', () => {
    for (const host of ['localhost:8095', 'heist.localhost', '127.0.0.1:8080', '[::1]:8080'])
      expect(visitorScheme(host, undefined, false)).toBe('http');
    expect(visitorScheme('localhost', 'https', false)).toBe('https');
  });
});

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (s) =>
        new Promise<void>((r) => {
          s.closeAllConnections();
          s.close(() => r());
        }),
    ),
  );
});
const listen = async (s: Server) => {
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return (s.address() as AddressInfo).port;
};

/** A pretend part that says who it is and what it was sent. */
const echo = (name: string) =>
  createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () =>
      res
        .writeHead(201, { 'content-type': 'application/json', 'set-cookie': ['a=1', 'b=2'] })
        .end(
          JSON.stringify({ name, url: req.url, method: req.method, body, headers: req.headers }),
        ),
    );
  });

async function boot(healthy = true) {
  const gameServer = echo('game');
  const wss = new WebSocketServer({ server: gameServer });
  wss.on('connection', (ws, req) => ws.on('message', (m) => ws.send(`${req.url}:${String(m)}`)));
  const game = await listen(gameServer);
  const admin = await listen(echo('admin'));
  const proxy = createOneAddressProxy({
    ports: { game, admin },
    web: (_req, res) =>
      res.writeHead(200, { 'content-type': 'text/html' }).end('<title>Game</title>'),
    health: async () => healthy,
  });
  return `127.0.0.1:${await listen(proxy)}`;
}

describe('OneAddressProxy', () => {
  it('sends each path to its part, keeping the Host, the body and every cookie', async () => {
    const at = await boot();
    const res = await fetch(`http://${at}/api/things?x=1`, {
      method: 'POST',
      body: 'hello',
      headers: { 'x-forwarded-proto': 'https' },
    });
    expect(res.status).toBe(201);
    expect(res.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
    const seen = (await res.json()) as {
      name: string;
      url: string;
      body: string;
      headers: Record<string, string>;
    };
    expect(seen).toMatchObject({ name: 'admin', url: '/api/things?x=1', body: 'hello' });
    expect(seen.headers.host).toBe(at);
    expect(seen.headers['x-forwarded-proto']).toBe('https');
    expect(seen.headers['x-forwarded-for']).toBe('127.0.0.1');

    expect(((await (await fetch(`http://${at}/lobby`)).json()) as { name: string }).name).toBe(
      'game',
    );
    expect(await (await fetch(`http://${at}/`)).text()).toContain('Game');
  });

  it('carries WebSockets to the game server', async () => {
    const at = await boot();
    const ws = new WebSocket(`ws://${at}/ws?room=1`);
    const reply = await new Promise<string>((resolve, reject) => {
      ws.on('open', () => ws.send('ping'));
      ws.on('message', (m) => resolve(String(m)));
      ws.on('error', reject);
    });
    ws.close();
    expect(reply).toBe('/ws?room=1:ping');
  });

  it('answers /health only once every part is up', async () => {
    expect((await fetch(`http://${await boot(true)}/health`)).status).toBe(200);
    expect((await fetch(`http://${await boot(false)}/health`)).status).toBe(503);
  });
});
