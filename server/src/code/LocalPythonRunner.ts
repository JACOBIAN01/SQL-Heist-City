import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CODE_LIMITS } from '@heist/shared';
import {
  CodeRunnerUnavailable,
  type CodeRunner,
  type CodeRunRequest,
  type TestRun,
} from './CodeRunner';

const RUN_TESTS = fileURLToPath(new URL('./run_tests.py', import.meta.url));

/** Whether this machine has a `python3` to run trusted programs with. */
export const hasLocalPython = (): boolean => spawnSync('python3', ['--version']).status === 0;

/**
 * Runs programs with this machine's own Python through the same `run_tests.py` the sealed runner
 * uses (Phase 52.7). NOT A SANDBOX: the program can reach the network and every file this user
 * can. Only for tests that check the project's own content (its solutions and starters), never
 * for anything a student or a teacher typed; nothing outside tests may construct it.
 */
export class LocalPythonRunner implements CodeRunner {
  probe(): Promise<boolean> {
    return Promise.resolve(hasLocalPython());
  }

  async run(request: CodeRunRequest): Promise<TestRun[]> {
    const dir = mkdtempSync(join(tmpdir(), 'heist-local-python-'));
    try {
      copyFileSync(RUN_TESTS, join(dir, 'run_tests.py'));
      writeFileSync(join(dir, 'main.py'), request.code);
      const out = await new Promise<string>((resolve, reject) => {
        const child = spawn('python3', ['run_tests.py'], { cwd: dir });
        let stdout = '';
        child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
        child.on('error', reject);
        child.on('close', (code) =>
          code === 0 ? resolve(stdout) : reject(new Error(`run_tests.py exited ${code}`)),
        );
        child.stdin.end(
          JSON.stringify({
            tests: request.inputs,
            testMs: CODE_LIMITS.testMs,
            memoryMb: CODE_LIMITS.memoryMb,
            outputBytes: CODE_LIMITS.outputBytes,
            totalMs: CODE_LIMITS.totalMs,
          }),
        );
      });
      return (JSON.parse(out) as { results: TestRun[] }).results;
    } catch (err) {
      throw new CodeRunnerUnavailable(`local python failed: ${(err as Error).message}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
