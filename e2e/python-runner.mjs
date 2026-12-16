// A stand-in for the sealed code runner in the browser tests (Phase 52.9). It answers the two
// Piston calls the game makes and runs the job with this machine's python3, so the game's real
// Piston client, run_tests.py and real Python are all exercised. NOT A SANDBOX: it listens on
// 127.0.0.1 only and only the tests' own programs reach it. The real runner and its isolation
// are tested against the real image in .github/workflows/runner.yml.
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

// The version the game asks for (PISTON_VERSIONS); whatever python3 this machine has runs it.
const RUNTIMES = [{ language: 'python', version: '3.12.0', aliases: ['py', 'python3'] }];
const MAX_BODY = 1 << 20;

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY) reject(new Error('request too large'));
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

async function execute(job) {
  const dir = await mkdtemp(join(tmpdir(), 'heist-e2e-runner-'));
  try {
    const files = job.files ?? [];
    for (const f of files) await writeFile(join(dir, basename(f.name)), f.content);
    const main = basename(files[0]?.name ?? 'main.py');
    return await new Promise((resolve) => {
      const child = spawn('python3', [main], { cwd: dir });
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8').on('data', (c) => (stdout += c));
      child.stderr.setEncoding('utf8').on('data', (c) => (stderr += c));
      const timer = setTimeout(() => child.kill('SIGKILL'), job.run_timeout ?? 20_000);
      child.on('close', (code, signal) => {
        clearTimeout(timer);
        resolve({ stdout, stderr, code, signal, output: stdout + stderr });
      });
      child.stdin.end(job.stdin ?? '');
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Starts the stand-in; resolves once it listens. */
export function startPythonRunner(port = 2001) {
  const server = createServer(async (req, res) => {
    const reply = (status, body) =>
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    try {
      if (req.method === 'GET' && req.url === '/api/v2/runtimes') return reply(200, RUNTIMES);
      if (req.method === 'POST' && req.url === '/api/v2/execute') {
        const job = await readJson(req);
        const run = await execute(job);
        return reply(200, { language: job.language, version: job.version, run });
      }
      reply(404, { message: 'not found' });
    } catch (err) {
      reply(400, { message: err.message });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () =>
      resolve({ url: `http://127.0.0.1:${port}`, close: () => server.close() }),
    );
  });
}
