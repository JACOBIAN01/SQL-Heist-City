import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LocalPythonRunner, hasLocalPython } from './LocalPythonRunner';

const root = fileURLToPath(new URL('../../../', import.meta.url));

describe('LocalPythonRunner (52.7)', () => {
  it.skipIf(!hasLocalPython())('runs a program once per input through run_tests.py', async () => {
    const runs = await new LocalPythonRunner().run({
      language: 'python',
      code: 'n = int(input())\nprint(n * 2)\n',
      inputs: ['3', 'x'],
    });
    expect(runs.map((r) => [r.status, r.stdout])).toEqual([
      ['ok', '6\n'],
      ['error', ''],
    ]);
  });

  it('is used by tests only: it is no sandbox', () => {
    let found = '';
    try {
      found = execFileSync(
        'git',
        ['grep', '-l', '--untracked', 'LocalPythonRunner', '--', '*.ts', '*.tsx'],
        { cwd: root, encoding: 'utf8' },
      );
    } catch {
      // git grep exits 1 when nothing matches.
    }
    const users = found
      .split('\n')
      .filter(Boolean)
      .filter((f) => !f.endsWith('.test.ts') && !f.endsWith('code/LocalPythonRunner.ts'));
    expect(users).toEqual([]);
  });
});
