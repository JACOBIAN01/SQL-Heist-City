import { describe, expect, it } from 'vitest';
import { questionTemplateSchema, type QuestionTemplate } from '@heist/shared';
import { sampleCodeQuestion } from '@heist/shared/fixtures';
import { FakeCodeRunner } from '../../code/FakeCodeRunner';
import type { TestRun } from '../../code/CodeRunner';
import { WatchedCodeRunner } from '../../code/WatchedCodeRunner';
import { StaticSettings } from '../../config/SettingsReader';
import { InMemoryQuestionRepository } from '../../questions/InMemoryQuestionRepository';
import { Grader } from '../../sql/Grader';
import { InProcessSandboxRunner } from '../../sql/SandboxRunner';
import { builtInDatasets } from '../../variants/datasets';
import { VariantBuilder } from '../../variants/VariantBuilder';
import { ChallengeService } from '../ChallengeService';
import { QuestionSelector } from '../QuestionSelector';
import { CodeTask } from './CodeTask';
import { taskHandler } from './handlers';

// Programs never run in these tests: the fake runner pretends, by what the code contains.
const TRACEBACK = 'Traceback (most recent call last):\n  File "main.py", line 2\nValueError: boom';
function pretend(code: string, input: string): Partial<TestRun> {
  const n = Number(input);
  if (code.includes('n * 2')) return { stdout: `${n * 2}\n` };
  if (code.includes('n + n')) return { stdout: `${n + n}  \n\n` }; // right, untidy
  if (code.includes('raise')) return { status: 'error', stderr: TRACEBACK };
  if (code.includes('while True')) return { status: 'timeout', ms: 2000 };
  return { stdout: `${input}\n` }; // prints the input back
}

const doubling: QuestionTemplate = questionTemplateSchema.parse({
  ...sampleCodeQuestion,
  slug: 'double-it',
  title: 'Double It',
  story_md: 'Read a number and print it doubled.',
  params: {},
  task: {
    kind: 'code',
    starter: 'n = int(input())\n',
    solution: 'n = int(input())\nprint(n * 2)\n',
    tests: [{ input: '3', sample: true }, { input: '50' }, { input: '0', output: '0' }],
  },
});

const program = (code: string) => ({ code: `n = int(input())\n${code}\n` });

function setUp(template = doubling) {
  const repo = new InMemoryQuestionRepository();
  const { id } = repo.create(template, null);
  const fake = new FakeCodeRunner(pretend);
  const runner = new WatchedCodeRunner(fake);
  let clock = 0;
  const service = new ChallengeService({
    matchSeed: 'm',
    selector: new QuestionSelector(repo, (kind) => kind !== 'code' || runner.available),
    variants: new VariantBuilder(builtInDatasets),
    grader: new Grader(new InProcessSandboxRunner()),
    settings: new StaticSettings(),
    now: () => (clock += 60_000), // past every cooldown and lockout
    codeRunner: runner,
  });
  // Open play leaves Python out (52.7): these questions come as a class gets them, released.
  const ask = { player: 'p', rewardKey: 'heal:small', allowedQuestions: new Set([id]) };
  return { service, fake, runner, ask };
}

async function issued(template = doubling) {
  const s = setUp(template);
  await s.runner.probe();
  const r = await s.service.issue(s.ask);
  if (!r.ok) throw new Error(r.reason);
  s.fake.requests.length = 0;
  return { ...s, challenge: r.challenge };
}

describe('grading programs (52.3)', () => {
  it('works out missing outputs from the solution, and shows only the samples', async () => {
    const prepared = await taskHandler('code').prepare({
      template: doubling,
      variant: new VariantBuilder(builtInDatasets).build(doubling, 'seed'),
      grader: new Grader(new InProcessSandboxRunner()),
      runner: new FakeCodeRunner(pretend),
    });
    expect(prepared.codeTests?.map((t) => t.output)).toEqual(['6\n', '100\n', '0']);
    expect(prepared.public).toEqual({
      kind: 'code',
      language: 'python',
      starter: 'n = int(input())\n',
      samples: [{ input: '3', output: '6\n' }],
    });
    expect(prepared.canRun).toBe(true);
  });

  it('hands a coding question out with no solution or hidden test in it', async () => {
    const { challenge } = await issued();
    expect(challenge.task).toMatchObject({ kind: 'code', samples: [{ input: '3' }] });
    const sent = JSON.stringify(challenge);
    expect(sent).not.toContain('n * 2');
    expect(sent).not.toContain('"50"');
  });

  it('is left out of open play: only a class that released it gets it (52.7)', async () => {
    const { service, runner } = setUp();
    await runner.probe();
    expect(await service.issue({ player: 'p', rewardKey: 'heal:small' })).toMatchObject({
      ok: false,
      reason: 'no_questions',
    });
  });

  it('is not handed out while the runner is down', async () => {
    const { service, fake, runner, ask } = setUp();
    fake.down = true;
    await runner.probe();
    expect(await service.issue(ask)).toMatchObject({
      ok: false,
      reason: 'no_questions',
    });
  });

  it('Run checks only the samples, and shows them in full', async () => {
    const { service, fake, challenge } = await issued();
    const run = await service.run('p', challenge.id, '', program('print(n)'));
    expect(fake.requests.map((r) => r.inputs)).toEqual([['3']]);
    expect(run).toEqual({
      ok: true,
      tests: [
        {
          sample: true,
          passed: false,
          failure: 'wrong_output',
          ms: 1,
          input: '3',
          expected: '6\n',
          got: '3\n',
          stderr: '',
        },
      ],
    });
  });

  it('Submit checks every test; a hidden test says only that it failed and why', async () => {
    const { service, challenge } = await issued();
    const result = await service.submit('p', challenge.id, '', program('print(n)'));
    if (result.status !== 'wrong') throw new Error(result.status);
    expect(result.feedback.message).toBe(
      '1 of 3 tests passed. Sample test 1 printed something else.',
    );
    expect(result.feedback.tests?.slice(1)).toEqual([
      { sample: false, passed: false, failure: 'wrong_output', ms: 1 },
      { sample: false, passed: true, ms: 1 },
    ]);
  });

  it('passes a right program, forgiving trailing spaces and blank lines', async () => {
    const { service, challenge } = await issued();
    expect((await service.submit('p', challenge.id, '', program('print(n + n)'))).status).toBe(
      'correct',
    );
  });

  it('shows a sample’s traceback but never a hidden test’s', async () => {
    const { service, challenge } = await issued();
    const result = await service.submit('p', challenge.id, '', program('raise ValueError()'));
    if (result.status !== 'wrong') throw new Error(result.status);
    expect(result.feedback.message).toBe(
      '0 of 3 tests passed. Sample test 1 stopped with an error.',
    );
    const [sample, hidden] = result.feedback.tests ?? [];
    expect(sample?.stderr).toContain('ValueError');
    expect(hidden).toEqual({ sample: false, passed: false, failure: 'error', ms: 1 });
  });

  it('names a program that runs too long', async () => {
    const { service, challenge } = await issued();
    const result = await service.submit('p', challenge.id, '', program('while True: pass'));
    expect(result.status === 'wrong' && result.feedback.message).toBe(
      '0 of 3 tests passed. Sample test 1 ran longer than 2 s.',
    );
  });

  it('refuses an empty or oversized program without running it', async () => {
    const { service, fake, challenge } = await issued();
    expect(await service.run('p', challenge.id, '', { code: '  \n' })).toMatchObject({
      ok: false,
      feedback: { code: 'no_program' },
    });
    expect(
      await service.run('p', challenge.id, '', { code: `print(1)\n# ${'x'.repeat(11_000)}` }),
    ).toMatchObject({ ok: false, feedback: { code: 'too_long' } });
    expect(fake.requests).toEqual([]);
  });

  it('says "unavailable" when the runner goes down, without a lockout, and takes it out of play', async () => {
    const { service, fake, runner, challenge } = await issued();
    fake.down = true;
    expect(await service.submit('p', challenge.id, '', program('print(n * 2)'))).toEqual({
      status: 'rejected',
      reason: 'unavailable',
    });
    expect(runner.available).toBe(false);
    fake.down = false;
    expect((await service.submit('p', challenge.id, '', program('print(n * 2)'))).status).toBe(
      'correct',
    );
  });

  it('skips a question whose solution fails one of its own tests', async () => {
    const broken = questionTemplateSchema.parse({
      ...doubling,
      task: { ...doubling.task, solution: 'raise SystemExit(1)' },
    });
    const { service, runner, ask } = setUp(broken);
    await runner.probe();
    // As for a broken SQL question: every draw is skipped, then the service gives up.
    expect(await service.issue(ask)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });
});

describe('different tests for each student (52.4)', () => {
  // Stands in for the sample question's solution: counts the codes above the limit in its code.
  function countAbove(code: string, input: string): Partial<TestRun> {
    const limit = Number(/c > (\d+)/.exec(code)?.[1]);
    if (!Number.isFinite(limit)) return { status: 'error', stderr: 'SyntaxError: {{limit}}' };
    const [n = '0', ...rest] = input.split('\n');
    const codes = rest.slice(0, Number(n)).map(Number);
    return { stdout: `${codes.filter((c) => c > limit).length}\n` };
  }
  const template = questionTemplateSchema.parse(sampleCodeQuestion);
  const variants = new VariantBuilder(builtInDatasets);
  const grader = new Grader(new InProcessSandboxRunner());
  const seedsByLimit = new Map<number, string[]>();
  for (let i = 0; i < 40; i++) {
    const seed = `student-${i}`;
    const limit = variants.build(template, seed).params.limit as number;
    seedsByLimit.set(limit, [...(seedsByLimit.get(limit) ?? []), seed]);
  }
  const [[limitA, [seedA, seedA2] = []] = [0, []], [limitB, [seedB] = []] = [0, []]] = [
    ...seedsByLimit,
  ].filter(([, seeds]) => seeds.length >= 2);

  function prepare(task: CodeTask, runner: FakeCodeRunner, seed: string | undefined) {
    return task.prepare({
      template,
      variant: variants.build(template, seed ?? ''),
      grader,
      runner,
    });
  }

  it('fills each student’s values into hidden inputs and the solution', async () => {
    expect(limitA).not.toBe(limitB);
    const runner = new FakeCodeRunner(countAbove);
    const task = new CodeTask();
    const a = await prepare(task, runner, seedA);
    const b = await prepare(task, runner, seedB);
    expect(a.codeTests?.[1]).toEqual({ input: `1\n${limitA}`, output: '0\n', sample: false });
    expect(b.codeTests?.[1]).toEqual({ input: `1\n${limitB}`, output: '0\n', sample: false });
    expect(runner.requests.map((r) => /c > (\d+)/.exec(r.code)?.[1])).toEqual([
      String(limitA),
      String(limitB),
    ]);
    expect(runner.requests.every((r) => !r.code.includes('{{'))).toBe(true);
  });

  it('works out the sample’s output for that student too', async () => {
    const prepared = await prepare(new CodeTask(), new FakeCodeRunner(countAbove), seedA);
    const above = [10, 99, 70].filter((c) => c > limitA).length;
    expect(prepared.public).toMatchObject({
      samples: [{ input: '3\n10\n99\n70', output: `${above}\n` }],
    });
  });

  it('runs the solution once for students who drew the same values', async () => {
    const runner = new FakeCodeRunner(countAbove);
    const task = new CodeTask();
    await prepare(task, runner, seedA);
    const again = await prepare(task, runner, seedA2);
    expect(runner.requests).toHaveLength(1);
    expect(again.codeTests?.[1]?.output).toBe('0\n');
  });

  it('without a runner, fills in the values but cannot check anything', async () => {
    const prepared = await taskHandler('code').prepare({
      template,
      variant: variants.build(template, seedA ?? ''),
      grader,
    });
    expect(prepared.codeTests?.map((t) => t.input)).toEqual(['3\n10\n99\n70', `1\n${limitA}`, '0']);
    expect(prepared.codeTests?.map((t) => t.output)).toEqual([undefined, undefined, '0']);
    expect(prepared.canRun).toBe(false);
  });

  it('skips a student whose values make an input too big', async () => {
    const huge = questionTemplateSchema.parse({
      ...doubling,
      params: { pad: { kind: 'pick', from: ['x'.repeat(9_000)] } },
      task: { ...doubling.task, tests: [{ input: '3', sample: true }, { input: '{pad}{pad}' }] },
    });
    await expect(
      new CodeTask().prepare({
        template: huge,
        variant: variants.build(huge, 's'),
        grader,
        runner: new FakeCodeRunner(pretend),
      }),
    ).rejects.toThrow("test 2's input is over 16 KB");
  });
});
