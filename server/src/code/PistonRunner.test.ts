import { describe, expect, it } from 'vitest';
import { CodeRunnerUnavailable } from './CodeRunner';
import { codeRunnerFromEnv, PistonRunner } from './PistonRunner';

const ok = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

function runnerAnswering(answer: (body: Record<string, unknown>) => Response | Promise<Response>) {
  const sent: Record<string, unknown>[] = [];
  const fetcher = (async (_url: URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    sent.push(body);
    return answer(body);
  }) as unknown as typeof fetch;
  return { runner: new PistonRunner('http://runner.test:2000', fetcher), sent };
}

const results = (n: number) => ({
  run: {
    code: 0,
    stderr: '',
    stdout: JSON.stringify({
      results: Array.from({ length: n }, (_, i) => ({
        status: 'ok',
        stdout: `${i}\n`,
        stderr: '',
        ms: 5,
      })),
    }),
  },
});

describe('PistonRunner (52.2)', () => {
  it('sends the test script first and the program as main.py, with inputs but no expected output', async () => {
    const { runner, sent } = runnerAnswering(() => ok(results(2)));
    const runs = await runner.run({ language: 'python', code: 'print(1)', inputs: ['a', 'b'] });
    expect(runs.map((r) => r.stdout)).toEqual(['0\n', '1\n']);
    const body = sent[0] as { files: { name: string; content: string }[]; stdin: string };
    expect(body).toMatchObject({ language: 'python', version: '3.12.0' });
    expect(body.files.map((f) => f.name)).toEqual(['run_tests.py', 'main.py']);
    expect(body.files[0]?.content).toContain('def run_one');
    expect(body.files[1]?.content).toBe('print(1)');
    expect(JSON.parse(body.stdin)).toEqual({
      tests: ['a', 'b'],
      testMs: 2000,
      memoryMb: 128,
      outputBytes: 65536,
      totalMs: 12000,
    });
  });

  it('says the runner is unavailable when it cannot be reached, errs, or answers nonsense', async () => {
    const cases = [
      () => Promise.reject(new TypeError('fetch failed')),
      () => new Response('busy', { status: 503 }),
      () => ok({ nope: true }),
      () => ok({ run: { code: 1, stderr: 'Traceback…', stdout: '' } }),
      () => ok({ run: { code: 0, stderr: '', stdout: 'not json' } }),
      () => ok(results(1)), // asked for two
    ];
    for (const answer of cases) {
      const { runner } = runnerAnswering(answer);
      await expect(
        runner.run({ language: 'python', code: '', inputs: ['a', 'b'] }),
      ).rejects.toThrow(CodeRunnerUnavailable);
    }
  });

  it('is set up from CODE_RUNNER_URL, and absent without it', () => {
    expect(codeRunnerFromEnv({ CODE_RUNNER_URL: 'http://runner:2000' })).toBeInstanceOf(
      PistonRunner,
    );
    expect(codeRunnerFromEnv({ CODE_RUNNER_URL: '  ' })).toBeUndefined();
    expect(codeRunnerFromEnv({})).toBeUndefined();
  });

  it('is ready only when Python at the pinned version is installed', async () => {
    const answering = (body: unknown, status = 200) =>
      new PistonRunner(
        'http://runner.test:2000',
        (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch,
      );
    expect(await answering([{ language: 'python', version: '3.12.0' }]).probe()).toBe(true);
    expect(await answering([{ language: 'python', version: '3.10.0' }]).probe()).toBe(false);
    expect(await answering([], 500).probe()).toBe(false);
    expect(await answering({ nope: 1 }).probe()).toBe(false);
    const down = new PistonRunner('http://runner.test:2000', (() =>
      Promise.reject(new TypeError('fetch failed'))) as unknown as typeof fetch);
    expect(await down.probe()).toBe(false);
  });
});
