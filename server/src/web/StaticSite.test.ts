import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer, request, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { precompress } from './precompress';
import { loadStaticSite } from './StaticSite';

let base: string;
let root: string;
let server: Server;
let port: number;
const INDEX = '<!doctype html><title>SQL Heist City</title>';
const BIG_SCRIPT = `export const city = ${JSON.stringify('bank '.repeat(4000))};\n`;

/** A request with node:http, which (unlike fetch) leaves compressed bodies as they came. */
function get(
  path: string,
  headers: Record<string, string> = {},
  method = 'GET',
): Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }),
      );
    });
    req.on('error', reject);
    req.end();
  });
}

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'static-site-'));
  root = join(base, 'dist');
  await mkdir(join(root, 'assets'), { recursive: true });
  await mkdir(join(root, 'legal'), { recursive: true });
  await mkdir(join(root, 'city'), { recursive: true });
  await writeFile(join(root, 'index.html'), INDEX);
  await writeFile(join(root, 'kit.html'), '<!doctype html><title>Kit</title>');
  await writeFile(join(root, 'legal', 'index.html'), '<!doctype html><title>Legal</title>');
  await writeFile(join(root, 'assets', 'main-abc123.js'), BIG_SCRIPT);
  await writeFile(join(root, 'assets', 'tiny-def456.css'), 'body{margin:0}');
  // Random bytes do not compress: no copy is worth keeping.
  await writeFile(join(root, 'city', 'kit.glb'), randomBytes(4096));
  // Outside the served folder: must never be reachable.
  await writeFile(join(base, 'secret.txt'), 'do not serve');
  await precompress(root);
  const site = await loadStaticSite(root);
  server = createServer((req, res) => site.handle(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(base, { recursive: true, force: true });
});

describe('precompress', () => {
  it('writes copies only where they pay, with the file’s own time', async () => {
    const js = join(root, 'assets', 'main-abc123.js');
    expect(brotliDecompressSync(await readFile(`${js}.br`)).toString()).toBe(BIG_SCRIPT);
    expect(gunzipSync(await readFile(`${js}.gz`)).toString()).toBe(BIG_SCRIPT);
    // To the second, which is what ETags and Last-Modified are made of.
    const seconds = async (f: string) => Math.floor((await stat(f)).mtimeMs / 1000);
    expect(await seconds(`${js}.br`)).toBe(await seconds(js));
    await expect(stat(join(root, 'assets', 'tiny-def456.css.br'))).rejects.toThrow(); // too small
    await expect(stat(join(root, 'city', 'kit.glb.br'))).rejects.toThrow(); // does not shrink
  });
});

describe('StaticSite', () => {
  it('serves the page with security headers, checked on every visit', async () => {
    const r = await get('/');
    expect(r.status).toBe(200);
    expect(r.body.toString()).toBe(INDEX);
    expect(r.headers).toMatchObject({
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-cache',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'strict-origin-when-cross-origin',
    });
    expect(r.headers.etag).toMatch(/^"[0-9a-f]+-[0-9a-f]+"$/);
    expect(r.headers['last-modified']).toBeDefined();
    expect((await get('/kit.html')).body.toString()).toContain('Kit');
    expect((await get('/legal/')).body.toString()).toContain('Legal');
    expect((await get('/legal')).body.toString()).toContain('Legal');
  });

  it('caches hashed assets for good, and a missing asset is a 404, not the page', async () => {
    const r = await get('/assets/main-abc123.js');
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(r.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(r.body.toString()).toBe(BIG_SCRIPT);
    const missing = await get('/assets/gone-000000.js');
    expect(missing.status).toBe(404);
    expect(missing.headers['cache-control']).toBe('no-store');
  });

  it('answers any other path with the page, as try_files did', async () => {
    const r = await get('/class/7?code=ABC');
    expect(r.status).toBe(200);
    expect(r.body.toString()).toBe(INDEX);
  });

  it.each([
    ['br', 'br', (b: Buffer) => brotliDecompressSync(b)],
    ['gzip, deflate, br', 'br', (b: Buffer) => brotliDecompressSync(b)],
    ['gzip, deflate', 'gzip', (b: Buffer) => gunzipSync(b)],
    ['br;q=0, gzip', 'gzip', (b: Buffer) => gunzipSync(b)],
    ['*', 'br', (b: Buffer) => brotliDecompressSync(b)],
  ])('Accept-Encoding %s gets the %s copy', async (accept, encoding, decode) => {
    const r = await get('/assets/main-abc123.js', { 'accept-encoding': accept });
    expect(r.headers['content-encoding']).toBe(encoding);
    expect(r.headers.vary).toBe('Accept-Encoding');
    expect(Number(r.headers['content-length'])).toBe(r.body.length);
    expect(decode(r.body).toString()).toBe(BIG_SCRIPT);
  });

  it('sends the plain file to a browser that takes no coding, or when no copy exists', async () => {
    const plain = await get('/assets/main-abc123.js', { 'accept-encoding': 'identity' });
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.body.toString()).toBe(BIG_SCRIPT);
    const glb = await get('/city/kit.glb', { 'accept-encoding': 'br, gzip' });
    expect(glb.headers['content-encoding']).toBeUndefined();
    expect(glb.headers['content-type']).toBe('model/gltf-binary');
    expect(glb.headers.vary).toBeUndefined();
    expect(glb.body.length).toBe(4096);
  });

  it('answers a revalidation with 304 and no body, per coding', async () => {
    const first = await get('/assets/main-abc123.js', { 'accept-encoding': 'br' });
    const again = await get('/assets/main-abc123.js', {
      'accept-encoding': 'br',
      'if-none-match': first.headers.etag ?? '',
    });
    expect(again.status).toBe(304);
    expect(again.body.length).toBe(0);
    expect(again.headers.etag).toBe(first.headers.etag);
    // The gzip copy is another representation: the brotli ETag does not match it.
    const gzip = await get('/assets/main-abc123.js', {
      'accept-encoding': 'gzip',
      'if-none-match': first.headers.etag ?? '',
    });
    expect(gzip.status).toBe(200);
    const page = await get('/');
    const since = await get('/', { 'if-modified-since': page.headers['last-modified'] ?? '' });
    expect(since.status).toBe(304);
    // If-None-Match wins over If-Modified-Since.
    const both = await get('/', {
      'if-none-match': '"other"',
      'if-modified-since': page.headers['last-modified'] ?? '',
    });
    expect(both.status).toBe(200);
  });

  it('answers HEAD with the headers only, and refuses other methods', async () => {
    const head = await get('/assets/main-abc123.js', {}, 'HEAD');
    expect(head.status).toBe(200);
    expect(Number(head.headers['content-length'])).toBe(Buffer.byteLength(BIG_SCRIPT));
    expect(head.body.length).toBe(0);
    const post = await get('/', {}, 'POST');
    expect(post.status).toBe(405);
    expect(post.headers.allow).toBe('GET, HEAD');
  });

  it.each(['/healthz', '/health'])('answers probes on %s', async (path) => {
    const r = await get(path);
    expect(r.status).toBe(200);
    expect(r.body.toString()).toBe('ok\n');
    expect(r.headers['cache-control']).toBe('no-store');
  });

  it.each([
    '/../secret.txt',
    '/%2e%2e/secret.txt',
    '/assets/..%2f..%2fsecret.txt',
    '/..%5csecret.txt',
    '//secret.txt',
  ])('never sends a file outside the folder: %s', async (path) => {
    const r = await get(path);
    expect(r.body.toString()).not.toContain('do not serve');
  });

  it('refuses a path that does not decode', async () => {
    expect((await get('/%E0%A4%A')).status).toBe(400);
  });

  it('will not start without an index.html', async () => {
    const empty = await mkdtemp(join(tmpdir(), 'static-empty-'));
    await expect(loadStaticSite(empty)).rejects.toThrow(/no index.html/);
    await rm(empty, { recursive: true, force: true });
  });
});
