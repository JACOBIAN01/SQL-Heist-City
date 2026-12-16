import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

// The script that runs inside the sealed runner, tried here with this machine's Python. Only the
// script's own logic is tested here; the sandbox around it is tested against Piston.
const script = fileURLToPath(new URL('./run_tests.py', import.meta.url));
const python = spawnSync('python3', ['--version']).status === 0;
const dirs: string[] = [];

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

interface Result {
  status: string;
  stdout: string;
  stderr: string;
  ms: number;
}

function run(program: string, tests: string[], over: Record<string, number> = {}): Result[] {
  const dir = mkdtempSync(join(tmpdir(), 'heist-code-'));
  dirs.push(dir);
  copyFileSync(script, join(dir, 'run_tests.py'));
  writeFileSync(join(dir, 'main.py'), program);
  const settings = {
    tests,
    testMs: 2000,
    memoryMb: 128,
    outputBytes: 4096,
    totalMs: 10_000,
    ...over,
  };
  const done = spawnSync('python3', ['run_tests.py'], {
    cwd: dir,
    input: JSON.stringify(settings),
    encoding: 'utf8',
  });
  expect(done.status).toBe(0);
  const lines = done.stdout.trim().split('\n');
  expect(lines).toHaveLength(1); // one JSON line, whatever the program printed
  return (JSON.parse(lines[0] ?? '{}') as { results: Result[] }).results;
}

describe.skipIf(!python)('run_tests.py (52.2)', () => {
  it('runs the program once per test, with that test on its input', () => {
    const results = run('n = int(input())\nprint(n * 2)\n', ['3', '50']);
    expect(results.map((r) => [r.status, r.stdout])).toEqual([
      ['ok', '6\n'],
      ['ok', '100\n'],
    ]);
  });

  it('reports a crash with the end of its traceback', () => {
    const [r] = run('n = int(input())\n', ['not a number']);
    expect(r?.status).toBe('error');
    expect(r?.stderr).toContain('ValueError');
  });

  it('stops a program that runs too long', () => {
    const [r] = run('while True:\n    pass\n', ['1'], { testMs: 300 });
    expect(r?.status).toBe('timeout');
    expect(r?.ms).toBeLessThan(2000);
  });

  it('stops a program that prints without end, and keeps only the cap', () => {
    const [r] = run('while True:\n    print("x" * 1000)\n', ['1'], { outputBytes: 1000 });
    expect(r?.status).toBe('output_limit');
    expect(r?.stdout.length).toBeLessThanOrEqual(1000);
  });

  it('skips the tests left once the whole budget is spent', () => {
    const results = run('import time\ntime.sleep(0.3)\nprint(1)\n', ['a', 'b', 'c'], {
      totalMs: 400,
    });
    // How many fit in the budget depends on how fast Python starts on a busy machine; what must
    // hold is that the first runs, the last is skipped, and nothing runs after a skip.
    const statuses = results.map((r) => r.status);
    expect(statuses[0]).toBe('ok');
    expect(statuses[2]).toBe('skipped');
    expect(statuses.join(' ')).toMatch(/^(ok )+(skipped ?)+$/);
  });

  it('gives the program none of the runner’s environment', () => {
    process.env.HEIST_SECRET_FOR_TEST = 'leak';
    const [r] = run('import os\nprint(os.environ.get("HEIST_SECRET_FOR_TEST"))\n', ['']);
    delete process.env.HEIST_SECRET_FOR_TEST;
    expect(r?.stdout).toBe('None\n');
  });

  it.skipIf(process.platform !== 'linux')('stops a program that takes too much memory', () => {
    const [r] = run('x = bytearray(512 * 1024 * 1024)\nprint(len(x))\n', ['1']);
    expect(r?.status).toBe('memory');
  });
});
