import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { CODE_LIMITS, type CodeLanguage } from '@heist/shared';
import {
  CodeRunnerUnavailable,
  type CodeRunner,
  type CodeRunRequest,
  type TestRun,
} from './CodeRunner';

/** The language versions installed in the runner (scripts/runner-dev.mjs and its image install these). */
export const PISTON_VERSIONS: Readonly<Record<CodeLanguage, string>> = { python: '3.12.0' };

/** Room for the runner to start Python and the last test to finish after the budget. */
const MARGIN_MS = 4000;

const RUN_TESTS = readFileSync(new URL('./run_tests.py', import.meta.url), 'utf8');

const runtimesSchema = z.array(z.object({ language: z.string(), version: z.string() }));
const replySchema = z.object({
  run: z.object({ stdout: z.string(), stderr: z.string(), code: z.number().nullable() }),
});
const resultsSchema = z.object({
  results: z.array(
    z.object({
      status: z.enum(['ok', 'error', 'timeout', 'memory', 'output_limit', 'skipped']),
      stdout: z.string(),
      stderr: z.string(),
      ms: z.number(),
    }),
  ),
});

/** The runner named by `CODE_RUNNER_URL`, or none: then coding questions are left out of play. */
export function codeRunnerFromEnv(env: NodeJS.ProcessEnv = process.env): PistonRunner | undefined {
  const url = env.CODE_RUNNER_URL?.trim();
  return url ? new PistonRunner(url) : undefined;
}

/**
 * Runs programs in a self-hosted Piston (https://github.com/engineer-man/piston, Phase 52.2): one
 * job per submission holding `run_tests.py` and the student's `main.py`, which runs every test
 * with its own limits. Piston itself keeps the job off the network and away from this server.
 */
export class PistonRunner implements CodeRunner {
  constructor(
    private readonly baseUrl: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async probe(): Promise<boolean> {
    try {
      const res = await this.fetcher(new URL('/api/v2/runtimes', this.baseUrl), {
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return false;
      const runtimes = runtimesSchema.parse(await res.json());
      return Object.entries(PISTON_VERSIONS).every(([language, version]) =>
        runtimes.some((r) => r.language === language && r.version === version),
      );
    } catch {
      return false;
    }
  }

  async run(request: CodeRunRequest): Promise<TestRun[]> {
    const runMs = CODE_LIMITS.totalMs + CODE_LIMITS.testMs + MARGIN_MS;
    const body = {
      language: request.language,
      version: PISTON_VERSIONS[request.language],
      files: [
        { name: 'run_tests.py', content: RUN_TESTS },
        { name: 'main.py', content: request.code },
      ],
      stdin: JSON.stringify({
        tests: request.inputs,
        testMs: CODE_LIMITS.testMs,
        memoryMb: CODE_LIMITS.memoryMb,
        outputBytes: CODE_LIMITS.outputBytes,
        totalMs: CODE_LIMITS.totalMs,
      }),
      run_timeout: runMs,
      run_cpu_time: runMs,
    };
    let reply: unknown;
    try {
      const res = await this.fetcher(new URL('/api/v2/execute', this.baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(runMs + MARGIN_MS),
      });
      if (!res.ok) throw new CodeRunnerUnavailable(`runner answered ${res.status}`);
      reply = await res.json();
    } catch (err) {
      if (err instanceof CodeRunnerUnavailable) throw err;
      throw new CodeRunnerUnavailable(`runner unreachable: ${(err as Error).message}`);
    }
    const parsed = replySchema.safeParse(reply);
    if (!parsed.success) throw new CodeRunnerUnavailable('runner answered in an unknown shape');
    const { run } = parsed.data;
    let results: z.infer<typeof resultsSchema>['results'];
    try {
      if (run.code !== 0) throw new Error(run.stderr.slice(-500) || `exit ${run.code}`);
      results = resultsSchema.parse(JSON.parse(run.stdout)).results;
    } catch (err) {
      throw new CodeRunnerUnavailable(`the test script failed: ${(err as Error).message}`);
    }
    if (results.length !== request.inputs.length)
      throw new CodeRunnerUnavailable('the test script ran the wrong number of tests');
    return results;
  }
}
