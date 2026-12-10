import { readdir, readFile, stat, utimes, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

/** Kinds of file worth compressing: text, and models (glTF binaries shrink by about half). */
const COMPRESSIBLE = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.map',
  '.svg',
  '.txt',
  '.webmanifest',
  '.glb',
  '.gltf',
  '.wasm',
]);
/** Smaller files are sent as they are: the headers would cost more than they save. */
const MIN_BYTES = 1024;
/** A copy is kept only if it saves at least this share of the bytes. */
const MIN_SAVING = 0.1;

export interface PrecompressResult {
  readonly files: number;
  readonly bytes: number;
  readonly brotliBytes: number;
}

/**
 * Writes `.br` and `.gz` copies next to each compressible file in `dir` (the client's build), so
 * the web role sends them without compressing per request (StaticSite). Runs at image build. Each
 * copy gets its file's modification time, so ETags and Last-Modified stay the same for all three.
 */
export async function precompress(dir: string): Promise<PrecompressResult> {
  let files = 0;
  let bytes = 0;
  let brotliBytes = 0;
  for (const file of await walk(dir)) {
    if (!COMPRESSIBLE.has(extname(file).toLowerCase())) continue;
    const info = await stat(file);
    if (info.size < MIN_BYTES) continue;
    const data = await readFile(file);
    const br = brotliCompressSync(data, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
      },
    });
    const gz = gzipSync(data, { level: constants.Z_BEST_COMPRESSION });
    let wrote = false;
    for (const [suffix, copy] of [
      ['.br', br],
      ['.gz', gz],
    ] as const) {
      if (copy.length > data.length * (1 - MIN_SAVING)) continue;
      await writeFile(file + suffix, copy);
      await utimes(file + suffix, info.atime, info.mtime);
      wrote = true;
    }
    if (!wrote) continue;
    files++;
    bytes += data.length;
    brotliBytes += Math.min(br.length, data.length);
  }
  return { files, bytes, brotliBytes };
}

async function walk(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.isDirectory()) found.push(...(await walk(path)));
    else if (item.isFile() && !path.endsWith('.br') && !path.endsWith('.gz')) found.push(path);
  }
  return found;
}
