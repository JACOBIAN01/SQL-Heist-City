import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TEST_MAP, mapById, questionTemplateSchema, type QuestionTemplate } from '@heist/shared';
import { sampleCodeQuestion } from '@heist/shared/fixtures';
import type { CodeRunner } from '../code/CodeRunner';
import { FakeCodeRunner } from '../code/FakeCodeRunner';
import { LocalPythonRunner, hasLocalPython } from '../code/LocalPythonRunner';
import { PistonRunner } from '../code/PistonRunner';
import { formatCodeLoad, runCodeLoad } from './CodeLoad';

const doubling = questionTemplateSchema.parse({
  ...sampleCodeQuestion,
  slug: 'double-it',
  story_md: 'Read a number and print it doubled.',
  params: {},
  task: {
    kind: 'code',
    starter: 'n = int(input())\n',
    solution: 'n = int(input())\nprint(n * 2)\n',
    tests: [{ input: '3', sample: true }, { input: '50' }],
  },
});

describe('the code load harness', () => {
  it('walks every student through Run, a wrong Submit and a right one', async () => {
    // Nothing runs: the fake doubles for the solution and prints nothing for the starter.
    const runner = new FakeCodeRunner((code, input) =>
      code.includes('n * 2') ? { stdout: `${Number(input) * 2}\n` } : {},
    );
    const r = await runCodeLoad({
      runner,
      questions: [doubling],
      players: 4,
      seconds: 1.5,
      everySec: 0.1,
      map: TEST_MAP,
      quietSeconds: 0.3,
    });
    expect(r.failures).toEqual({});
    expect(r.correct).toBeGreaterThan(4);
    expect(r.runMs.count).toBeGreaterThanOrEqual(r.correct);
    expect(r.submitMs.count).toBeGreaterThanOrEqual(2 * r.correct);
    expect(r.tickMs.count).toBeGreaterThan(10); // the match really ticked meanwhile
    expect(r.quietTickMs.count).toBeGreaterThan(2);
    expect(formatCodeLoad(r)).toContain('nothing went wrong');
  });
});

// Phase 52.9: 100 students submitting the shipped Python questions beside 100 bots in the real
// city. CI runs it against the real runner (.github/workflows/runner.yml sets SEALED_RUNNER_URL);
// CODE_LOAD_LOCAL=1 runs it on this machine's Python instead (not a sandbox: our own programs).
const sealed = process.env.SEALED_RUNNER_URL;
const local = process.env.CODE_LOAD_LOCAL === '1' && hasLocalPython();
const seconds = Number(process.env.CODE_LOAD_SECONDS ?? 60);

describe.skipIf(!sealed && !local)('100 students submitting Python (52.9)', () => {
  it(
    'keeps the tick under 15 ms and answers every Run and Submit within 3 s',
    async () => {
      const file = new URL('../../../content/questions/code-python.json', import.meta.url);
      const questions = (
        JSON.parse(readFileSync(file, 'utf8')) as { questions: unknown[] }
      ).questions.map((q): QuestionTemplate => questionTemplateSchema.parse(q));
      const city = mapById('city');
      if (!city) throw new Error('the city map is missing');
      const runner: CodeRunner = sealed ? new PistonRunner(sealed) : new LocalPythonRunner();
      const r = await runCodeLoad({
        runner,
        questions,
        players: 100,
        seconds,
        everySec: 10,
        map: city,
      });
      console.log(formatCodeLoad(r));
      expect(r.failures).toEqual({});
      expect(r.correct).toBeGreaterThan(0);
      expect(r.tickMs.p95).toBeLessThan(15);
      expect(r.runMs.max).toBeLessThan(3000);
      expect(r.submitMs.max).toBeLessThan(3000);
    },
    (seconds + 120) * 1000,
  );
});
