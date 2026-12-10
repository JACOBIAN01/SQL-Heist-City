import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, relative, sep } from 'node:path';
import { setSecurityHeaders } from '../http/securityHeaders';

/** What each kind of file is sent as; anything else goes out as plain bytes. */
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
  '.ktx2': 'image/ktx2',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

/** Precompressed copies the image build writes next to a file (precompress.ts), best first. */
const ENCODINGS = [
  { name: 'br', suffix: '.br' },
  { name: 'gzip', suffix: '.gz' },
] as const;
type Encoding = (typeof ENCODINGS)[number]['name'];

interface Variant {
  readonly file: string;
  readonly size: number;
  readonly etag: string;
}

interface Entry {
  readonly type: string;
  readonly modified: Date;
  readonly plain: Variant;
  readonly encoded: Partial<Record<Encoding, Variant>>;
}

/** Hashed build output: the name changes whenever the content does. */
const IMMUTABLE = 'public, max-age=31536000, immutable';

export interface StaticSite {
  /** Files it can serve (precompressed copies not counted). */
  readonly files: number;
  handle(req: IncomingMessage, res: ServerResponse): void;
}

/**
 * The game page's files over HTTP, the way nginx served them before the three images became one
 * (Phase 38): hashed `/assets/` cached for good and every page checked each time; a path that is
 * no file gets `index.html`, except under `/assets/`, where it is a 404; precompressed copies go to
 * browsers that take them; `/healthz` and `/health` answer probes. The folder is read once at
 * start (the image's files never change), so only those files can ever be sent: no path from a
 * request reaches the disk.
 */
export async function loadStaticSite(root: string): Promise<StaticSite> {
  const files = await walk(root);
  const present = new Set(files);
  const entries = new Map<string, Entry>();
  for (const file of files) {
    // A compressed copy of a file that exists is that file's variant, not a page of its own.
    const isCopy = ENCODINGS.some(
      (e) => file.endsWith(e.suffix) && present.has(file.slice(0, -e.suffix.length)),
    );
    if (isCopy) continue;
    const info = await stat(file);
    const encoded: Partial<Record<Encoding, Variant>> = {};
    for (const e of ENCODINGS) {
      if (!present.has(file + e.suffix)) continue;
      const size = (await stat(file + e.suffix)).size;
      encoded[e.name] = { file: file + e.suffix, size, etag: etagOf(info.mtime, size, e.name) };
    }
    const key = `/${relative(root, file).split(sep).join('/')}`;
    entries.set(key, {
      type: TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
      // HTTP dates have whole seconds; a finer time would never match If-Modified-Since.
      modified: new Date(Math.floor(info.mtimeMs / 1000) * 1000),
      plain: { file, size: info.size, etag: etagOf(info.mtime, info.size) },
      encoded,
    });
  }
  if (!entries.has('/index.html'))
    throw new Error(`no index.html in ${root}: build the client first`);

  return {
    files: entries.size,
    handle(req, res) {
      setSecurityHeaders(res);
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('allow', 'GET, HEAD');
        plainText(res, 405, 'Method not allowed');
        return;
      }
      let path: string;
      try {
        path = decodeURIComponent(new URL(req.url ?? '/', 'http://site').pathname);
      } catch {
        plainText(res, 400, 'Bad request');
        return;
      }
      if (path === '/healthz' || path === '/health') {
        res.setHeader('cache-control', 'no-store');
        plainText(res, 200, 'ok', req.method === 'HEAD');
        return;
      }
      const asset = path.startsWith('/assets/');
      const entry =
        entries.get(path) ??
        entries.get(path.endsWith('/') ? `${path}index.html` : `${path}/index.html`) ??
        (asset ? undefined : entries.get('/index.html'));
      if (!entry) {
        res.setHeader('cache-control', 'no-store');
        plainText(res, 404, 'Not found');
        return;
      }
      send(req, res, entry, asset ? IMMUTABLE : 'no-cache');
    },
  };
}

function send(req: IncomingMessage, res: ServerResponse, entry: Entry, cache: string): void {
  const accepted = acceptedEncodings(req.headers['accept-encoding']);
  const encoding = ENCODINGS.find((e) => entry.encoded[e.name] && accepted.has(e.name))?.name;
  const variant = (encoding && entry.encoded[encoding]) || entry.plain;
  res.setHeader('cache-control', cache);
  res.setHeader('etag', variant.etag);
  res.setHeader('last-modified', entry.modified.toUTCString());
  if (Object.keys(entry.encoded).length > 0) res.setHeader('vary', 'Accept-Encoding');
  if (notModified(req, variant.etag, entry.modified)) {
    res.writeHead(304).end();
    return;
  }
  res.setHeader('content-type', entry.type);
  res.setHeader('content-length', variant.size);
  if (encoding) res.setHeader('content-encoding', encoding);
  res.writeHead(200);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(variant.file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

/** If-None-Match wins over If-Modified-Since, as in RFC 9110. */
function notModified(req: IncomingMessage, etag: string, modified: Date): boolean {
  const match = req.headers['if-none-match'];
  if (match !== undefined)
    return (
      match.trim() === '*' ||
      match.split(',').some((tag) => tag.trim().replace(/^W\//, '') === etag)
    );
  const since = Date.parse(req.headers['if-modified-since'] ?? '');
  return !Number.isNaN(since) && since >= modified.getTime();
}

/** The content codings a request takes: `br;q=0` refuses one, `*` takes any. */
function acceptedEncodings(header: string | string[] | undefined): Set<string> {
  const accepted = new Set<string>();
  for (const part of (Array.isArray(header) ? header.join(',') : (header ?? '')).split(',')) {
    const [name = '', ...params] = part.trim().toLowerCase().split(';');
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    if (!name || (q !== undefined && Number(q.slice(2)) === 0)) continue;
    if (name === '*') for (const e of ENCODINGS) accepted.add(e.name);
    accepted.add(name);
  }
  return accepted;
}

/** nginx's form, plus the coding, so a cache never mixes a compressed copy with the plain file. */
function etagOf(modified: Date, size: number, encoding?: Encoding): string {
  const base = `${Math.floor(modified.getTime() / 1000).toString(16)}-${size.toString(16)}`;
  return `"${base}${encoding ? `-${encoding}` : ''}"`;
}

function plainText(res: ServerResponse, status: number, text: string, headOnly = false): void {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(headOnly ? undefined : `${text}\n`);
}

async function walk(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.isDirectory()) found.push(...(await walk(path)));
    else if (item.isFile()) found.push(path);
  }
  return found;
}
