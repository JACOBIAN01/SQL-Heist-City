#!/usr/bin/env node
// The sealed code runner for development (Phase 52.2): Piston in Docker, with Python installed.
// Student programs run there, never in the game server. Needs Docker running.
//   node scripts/runner-dev.mjs start|stop|status|url
// Then set CODE_RUNNER_URL to the printed address for the game server and the admin.
import { spawnSync } from 'node:child_process';

const NAME = 'heist-runner';
export const RUNNER_PORT = Number(process.env.RUNNER_DEV_PORT ?? 2000);
export const runnerUrl = () => `http://127.0.0.1:${RUNNER_PORT}`;
// Pinned to one build: Piston publishes only "latest" (built 2025-02-08, linux/amd64 only, so on
// Apple silicon Docker runs it under emulation).
const IMAGE =
  'ghcr.io/engineer-man/piston@sha256:2f66b7456189c4d713aa986d98eccd0b6ee16d26c7ec5f21b30e942756fd127a';
const PYTHON = '3.12.0'; // server/src/code/PistonRunner.ts PISTON_VERSIONS
// Piston's own defaults are 3 s per job and 1 KB of output; a submission runs every test in one job.
const LIMITS = {
  PISTON_DISABLE_NETWORKING: 'true',
  PISTON_RUN_TIMEOUT: '20000',
  PISTON_RUN_CPU_TIME: '20000',
  PISTON_OUTPUT_MAX_SIZE: '2000000',
  PISTON_MAX_PROCESS_COUNT: '64',
};

const docker = (args, options = {}) =>
  spawnSync('docker', args, { encoding: 'utf8', stdio: 'pipe', ...options });

function running() {
  const r = docker(['inspect', '-f', '{{.State.Running}}', NAME]);
  return r.status === 0 && r.stdout.trim() === 'true';
}

async function api(path, init) {
  const res = await fetch(`${runnerUrl()}${path}`, init);
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function waitForApi() {
  for (let i = 0; i < 60; i++) {
    try {
      return await api('/api/v2/runtimes');
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error('the runner did not answer within a minute (docker logs heist-runner)');
}

export async function start() {
  if (docker(['info']).status !== 0) throw new Error('Docker is not running');
  if (!running()) {
    docker(['rm', '-f', NAME]);
    const env = Object.entries(LIMITS).flatMap(([k, v]) => ['-e', `${k}=${v}`]);
    // Privileged: Piston sandboxes each job with isolate, which needs cgroups and namespaces.
    const r = docker(
      [
        'run',
        '-d',
        '--name',
        NAME,
        '--privileged',
        '--platform',
        'linux/amd64',
        ...env,
        '-p',
        `127.0.0.1:${RUNNER_PORT}:2000`,
        '-v',
        'heist-runner-packages:/piston/packages',
        IMAGE,
      ],
      { stdio: 'inherit' },
    );
    if (r.status !== 0) throw new Error('docker run failed');
  }
  const runtimes = await waitForApi();
  if (!runtimes.some((r) => r.language === 'python' && r.version === PYTHON)) {
    console.log(`installing Python ${PYTHON} in the runner (once; kept in a Docker volume)…`);
    await api('/api/v2/packages', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ language: 'python', version: PYTHON }),
    });
  }
  console.log(`runner ready: CODE_RUNNER_URL=${runnerUrl()}`);
}

const command = process.argv[2];
if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    if (command === 'start') await start();
    else if (command === 'stop') {
      docker(['rm', '-f', NAME]);
      console.log('runner stopped');
    } else if (command === 'status')
      console.log(running() ? `running at ${runnerUrl()}` : 'stopped');
    else if (command === 'url') console.log(runnerUrl());
    else {
      console.error('usage: runner-dev.mjs start|stop|status|url');
      process.exit(2);
    }
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
