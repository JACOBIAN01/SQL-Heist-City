import { describe, expect, it } from 'vitest';
import { PistonRunner } from './PistonRunner';

// Against a real runner (Phases 52.2 and 52.8): the image from deploy/runner, started privileged
// as the cluster runs it. CI's "Code runner" workflow does this; by hand:
//   npm run runner:dev -- start
//   SEALED_RUNNER_URL=http://127.0.0.1:2000 npx vitest run --project server PistonRunner.sealed
// These are the walls around a student's program: no network, nothing of the runner's own,
// limits on time, memory, output and processes, and a runner that survives them all.
const url = process.env.SEALED_RUNNER_URL;
const runner = url ? new PistonRunner(url) : undefined;

async function run(code: string, inputs: string[] = ['']) {
  if (!runner) throw new Error('SEALED_RUNNER_URL is not set');
  return runner.run({ language: 'python', code, inputs });
}

describe.skipIf(!runner)('the sealed runner (52.2, 52.8)', () => {
  it('answers, with Python at the pinned version', async () => {
    expect(await runner?.probe()).toBe(true);
    const [r] = await run('import sys\nprint(sys.version_info[:2] == (3, 12))\nprint(input())\n', [
      'vault',
    ]);
    expect(r).toMatchObject({ status: 'ok', stdout: 'True\nvault\n' });
  });

  it('runs each test with its own input', async () => {
    const runs = await run('n = int(input())\nprint(n * 2)\n', ['3', '50', 'x']);
    expect(runs.map((r) => [r.status, r.stdout])).toEqual([
      ['ok', '6\n'],
      ['ok', '100\n'],
      ['error', ''],
    ]);
  });

  it('keeps a program off the network', async () => {
    const [r] = await run(
      [
        'import socket',
        'for target in [("1.1.1.1", 53), ("heist-game", 8080), ("example.com", 80)]:',
        '    try:',
        '        socket.create_connection(target, timeout=2).close()',
        '        print("reached", target[0])',
        '    except OSError:',
        '        print("blocked")',
      ].join('\n'),
    );
    expect(r?.stdout).toBe('blocked\nblocked\nblocked\n');
  });

  it('shows a program none of the runner’s own files or settings', async () => {
    const [r] = await run(
      [
        'import os',
        'for path in ["/piston_api/src/config.js", "/etc/shadow"]:',
        '    try:',
        '        open(path).read(1)',
        '        print("read", path)',
        '    except OSError:',
        '        print("denied")',
        'try:',
        '    open("/usr/heist-was-here", "w").write("x")',
        '    print("wrote outside its box")',
        'except OSError:',
        '    print("denied")',
        'print(sorted(k for k in os.environ if k.startswith("PISTON")))',
      ].join('\n'),
    );
    expect(r?.stdout).toBe('denied\ndenied\ndenied\n[]\n');
  });

  it('stops a program that runs too long, takes too much memory or prints too much', async () => {
    const [loop] = await run('while True:\n    pass\n');
    expect(loop?.status).toBe('timeout');
    const [big] = await run('x = bytearray(512 * 1024 * 1024)\nprint(len(x))\n');
    expect(big?.status).toBe('memory');
    const [flood] = await run('while True:\n    print("x" * 1000)\n');
    expect(flood?.status).toBe('output_limit');
  }, 60_000);

  it('survives a fork bomb, and runs the next program as usual', async () => {
    await run(
      [
        'import os',
        'for _ in range(500):',
        '    try:',
        '        if os.fork() == 0:',
        '            import time',
        '            time.sleep(5)',
        '            os._exit(0)',
        '    except OSError:',
        '        break',
        'print("done")',
      ].join('\n'),
    );
    const [after] = await run('print(input())\n', ['still here']);
    expect(after).toMatchObject({ status: 'ok', stdout: 'still here\n' });
  }, 60_000);

  it('runs many submissions at once', async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) => run('print(int(input()) + 1)\n', [String(i)])),
    );
    expect(results.map((r) => r[0]?.stdout)).toEqual(
      Array.from({ length: 12 }, (_, i) => `${i + 1}\n`),
    );
  }, 60_000);
});
