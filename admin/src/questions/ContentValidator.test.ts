import { describe, expect, it } from 'vitest';
import { sampleCodeQuestion, sampleQuestion } from '@heist/shared/fixtures';
import { FakeCodeRunner } from '@heist/server/code/FakeCodeRunner';
import { Grader } from '@heist/server/sql/Grader';
import { InProcessSandboxRunner } from '@heist/server/sql/SandboxRunner';
import { builtInDatasets } from '@heist/server/variants/datasets';
import { VariantBuilder } from '@heist/server/variants/VariantBuilder';
import { ContentValidator } from './ContentValidator';
import { QuestionTester } from './QuestionTester';

const validator = new ContentValidator(
  new QuestionTester(new VariantBuilder(builtInDatasets), new Grader(new InProcessSandboxRunner())),
  { seeds: 10, minDifferentAnswerRate: 0.95, slowMs: 1000, exampleSeeds: 3 },
);

describe('ContentValidator', () => {
  it('passes good content and counts tiers', async () => {
    const report = await validator.validate([
      { name: 't1.json', data: { questions: [sampleQuestion] } },
    ]);
    expect(report).toEqual({ questions: 1, byTier: { 1: 1 }, problems: [] });
  });

  it('checks that players get a worked example with rows', async () => {
    const real = new QuestionTester(
      new VariantBuilder(builtInDatasets),
      new Grader(new InProcessSandboxRunner()),
    );
    // A tester whose examples always come out empty, as a question too picky for small data would.
    const empty = {
      test: async (...args: Parameters<QuestionTester['test']>) => {
        const report = await real.test(...args);
        return {
          ...report,
          seeds: report.seeds.map((s) =>
            s.example ? { ...s, example: { ...s.example, found: false } } : s,
          ),
        };
      },
    } as unknown as QuestionTester;
    const report = await new ContentValidator(empty, {
      seeds: 10,
      minDifferentAnswerRate: 0.95,
      slowMs: 1000,
      exampleSeeds: 3,
    }).validate([{ name: 't1.json', data: [sampleQuestion] }]);
    expect(report.problems.map((p) => p.message)).toEqual([
      '3/3 seeds have no worked example with rows (first: qa-1)',
    ]);
  });

  it('reports schema errors, duplicate slugs, failing seeds and shareable answers', async () => {
    const constantAnswer = {
      ...sampleQuestion,
      slug: 'constant',
      params: {},
      story_md: 'How many tables are there?',
      reference_sql: 'SELECT 1',
    };
    const report = await validator.validate([
      { name: 'a.json', data: [sampleQuestion, { ...sampleQuestion, tier: 9 }] },
      {
        name: 'b.json',
        data: [
          sampleQuestion,
          { ...sampleQuestion, slug: 'broken', reference_sql: 'SELECT nope FROM employees' },
          constantAnswer,
        ],
      },
      { name: 'c.json', data: { nope: true } },
    ]);
    const messages = report.problems.map((p) => `${p.file}:${p.slug}:${p.message}`);
    expect(messages).toEqual([
      expect.stringMatching(/^a\.json:emp-high-earners-dept:tier:/),
      'b.json:emp-high-earners-dept:duplicate slug (also in a.json)',
      expect.stringMatching(/^b\.json:broken:10\/10 seeds fail — qa-1: .*no such column/),
      expect.stringMatching(/^b\.json:constant:100% of player pairs get the same answer/),
      'c.json:null:not a question list',
    ]);
  });

  it('checks task kinds: a fix whose broken query already works is flagged; choice needs no rows', async () => {
    const fix = {
      ...sampleQuestion,
      slug: 'fix-noop',
      task: { kind: 'fix', broken_sql: sampleQuestion.reference_sql },
    };
    const choice = {
      ...sampleQuestion,
      slug: 'choice-ok',
      rcsbe: 'R',
      bloom: 'remember',
      reference_sql: '',
      task: {
        kind: 'choice',
        parts: [
          {
            prompt_md: 'Which keyword filters rows?',
            options: [
              { id: 'a', text_md: 'WHERE' },
              { id: 'b', text_md: 'ORDER BY' },
            ],
            correct: ['a'],
          },
        ],
      },
    };
    const report = await validator.validate([{ name: 'k.json', data: [fix, choice] }]);
    expect(report.problems.map((p) => `${p.slug}: ${p.message}`)).toEqual([
      expect.stringMatching(/^fix-noop: 10\/10 seeds fail .*the given broken query already passes/),
    ]);
  });
});

describe('ContentValidator on coding questions (52.4)', () => {
  const summing = {
    ...sampleCodeQuestion,
    slug: 'sum-them',
    title: 'Sum Them',
    story_md: 'Read a count, then that many numbers, and print their sum.',
    params: { big: { kind: 'int', min: 1, max: 100_000 } },
    task: {
      kind: 'code',
      solution: 'n = int(input())\nprint(sum(int(input()) for _ in range(n)))\n',
      tests: [{ input: '2\n3\n4', sample: true }, { input: '2\n{big}\n1' }],
    },
  };
  // Stands in for running the solution: sums the numbers after the count.
  const sums = () =>
    new FakeCodeRunner((_code, input) => {
      const [n = '0', ...rest] = input.split('\n');
      return { stdout: `${rest.slice(0, Number(n)).reduce((a, b) => a + Number(b), 0)}\n` };
    });
  const validatorWith = (runner?: FakeCodeRunner) =>
    new ContentValidator(
      new QuestionTester(
        new VariantBuilder(builtInDatasets),
        new Grader(new InProcessSandboxRunner()),
        undefined,
        runner,
      ),
      { seeds: 40, minDifferentAnswerRate: 0.95, slowMs: 1000, exampleSeeds: 3 },
    );

  it('passes a question whose students get different tests', async () => {
    const runner = sums();
    const report = await validatorWith(runner).validate([{ name: 'c.json', data: [summing] }]);
    expect(report.problems).toEqual([]);
    expect(runner.requests.length).toBeGreaterThan(0);
  });

  it('warns that nothing was run without a runner, and still checks the inputs vary', async () => {
    const report = await validatorWith().validate([{ name: 'c.json', data: [summing] }]);
    expect(report.problems.map((p) => [p.level, p.message])).toEqual([
      [
        'warning',
        'the solution was not run (set CODE_RUNNER_URL): its outputs, and that it passes its own tests, are unchecked',
      ],
    ]);
  });

  it('fails a question where every student gets the same tests', async () => {
    const same = {
      ...summing,
      params: {},
      task: { ...summing.task, tests: [{ input: '1\n5', sample: true }, { input: '2\n1\n1' }] },
    };
    const report = await validatorWith(sums()).validate([{ name: 'c.json', data: [same] }]);
    expect(report.problems.map((p) => p.message)).toEqual([
      '100% of player pairs get the same answer (max 5%) — players could share answers',
    ]);
  });

  it('fails a question whose solution fails one of its tests', async () => {
    const broken = new FakeCodeRunner(() => ({ status: 'error', stderr: 'NameError: x' }));
    // A solution of its own: outputs are remembered by solution and input across questions.
    const typo = { ...summing, task: { ...summing.task, solution: 'print(totl)\n' } };
    const report = await validatorWith(broken).validate([{ name: 'c.json', data: [typo] }]);
    expect(report.problems[0]?.message).toContain('40/40 seeds fail');
    expect(report.problems[0]?.message).toContain(
      'the solution fails test 1 (error): NameError: x',
    );
  });
});
