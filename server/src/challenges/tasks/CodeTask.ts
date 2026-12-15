import {
  CODE_LIMITS,
  type CodeTestFailure,
  type CodeTestReport,
  type QuestionTask,
  type TaskKind,
} from '@heist/shared';
import { CodeRunnerUnavailable, type TestRun } from '../../code/CodeRunner';
import { sameOutput } from '../../code/compareOutput';
import { OutputCache } from '../../code/OutputCache';
import { ReferenceQueryError } from '../../sql/Grader';
import { renderCode, renderTemplate } from '../../variants/render';
import type { Feedback } from '../../sql/FeedbackBuilder';
import type {
  PreparedCodeTest,
  PreparedTask,
  Submission,
  TaskContext,
  TaskGrade,
  TaskHandler,
  TaskTryOut,
} from './TaskHandler';

type Code = Extract<QuestionTask, { kind: 'code' }>;

const UNAVAILABLE = 'Programs cannot be checked right now.';

/**
 * Write a program (Phase 52): it reads each test's input and must print its output. The
 * program runs in the sealed runner, never here; this class only decides what to run and
 * compares what came back. Run checks the sample tests for free; Submit checks them all.
 */
export class CodeTask implements TaskHandler {
  readonly kind: TaskKind = 'code';

  constructor(private readonly outputs = new OutputCache()) {}

  async prepare(ctx: TaskContext): Promise<PreparedTask> {
    const task = ctx.template.task as Code;
    const { params } = ctx.variant;
    const codeTests = await this.testsFor(ctx, task, renderCode(task.solution, params));
    const samples = codeTests.flatMap((t) =>
      t.sample && t.output !== undefined ? [{ input: t.input, output: t.output }] : [],
    );
    return {
      public: {
        kind: 'code',
        language: task.language,
        starter: renderCode(task.starter, params),
        samples,
      },
      // Without a runner, outputs left to the solution are unknown and nothing can be checked:
      // the picker does not hand such a question out, and the admin shows what it can.
      canRun: !!ctx.runner && codeTests.every((t) => t.output !== undefined),
      hasExample: false,
      oneGo: false,
      codeTests,
    };
  }

  async grade(ctx: TaskContext, prepared: PreparedTask, s: Submission): Promise<TaskGrade> {
    const checked = await this.check(ctx, prepared, s, () => true);
    if (checked.status !== 'ok') return checked;
    const { tests } = checked;
    const passed = tests.filter((t) => t.passed).length;
    if (passed === tests.length) return { status: 'correct', share: 1 };
    return { status: 'wrong', feedback: failedFeedback(tests, passed) };
  }

  tryOut(ctx: TaskContext, prepared: PreparedTask, s: Submission): Promise<TaskTryOut> {
    return this.check(ctx, prepared, s, (t) => t.sample);
  }

  /** Runs the program on the chosen tests and reports each the way the student may see it. */
  private async check(
    ctx: TaskContext,
    prepared: PreparedTask,
    s: Submission,
    chosen: (t: PreparedCodeTest) => boolean,
  ): Promise<TaskTryOut> {
    const { runner } = ctx;
    if (!runner || !prepared.codeTests?.every((t) => t.output !== undefined))
      return { status: 'unavailable', reason: UNAVAILABLE };
    const code = s.answer?.code ?? '';
    const problem = programProblem(code);
    if (problem) return { status: 'error', feedback: problem };
    const task = ctx.template.task as Code;
    const tests = prepared.codeTests.filter(chosen);
    let runs: TestRun[];
    try {
      runs = await runner.run({ language: task.language, code, inputs: tests.map((t) => t.input) });
    } catch (err) {
      if (err instanceof CodeRunnerUnavailable)
        return { status: 'unavailable', reason: UNAVAILABLE };
      throw err;
    }
    return { status: 'ok', tests: tests.map((t, i) => report(t, runs[i], task.compare)) };
  }

  /**
   * This student's tests: their values filled into each input, and each output as written or
   * what the teacher's solution prints for that input (remembered across students).
   */
  private async testsFor(
    ctx: TaskContext,
    task: Code,
    solution: string,
  ): Promise<PreparedCodeTest[]> {
    const { slug, seed, params } = ctx.variant;
    const inputs = task.tests.map((t, i) => {
      const input = renderTemplate(t.input, params);
      if (Buffer.byteLength(input, 'utf8') > CODE_LIMITS.inputBytes)
        throw new ReferenceQueryError(
          slug,
          seed,
          `test ${i + 1}'s input is over ${CODE_LIMITS.inputBytes / 1024} KB with this student's values`,
        );
      return input;
    });
    const keyOf = (input: string) => OutputCache.key(task.language, solution, input);
    const printed = new Map<number, string>();
    const toRun: number[] = [];
    for (const [i, t] of task.tests.entries()) {
      if (t.output !== undefined) continue;
      const known = this.outputs.get(keyOf(inputs[i] ?? ''));
      if (known !== undefined) printed.set(i, known);
      else toRun.push(i);
    }
    if (ctx.runner && toRun.length) {
      const runs = await ctx.runner.run({
        language: task.language,
        code: solution,
        inputs: toRun.map((i) => inputs[i] ?? ''),
      });
      for (const [k, i] of toRun.entries()) {
        const run = runs[k];
        if (run?.status !== 'ok')
          throw new ReferenceQueryError(
            slug,
            seed,
            `the solution fails test ${i + 1} (${run?.status ?? 'no result'}): ${lastLine(run?.stderr ?? '')}`,
          );
        printed.set(i, run.stdout);
        this.outputs.set(keyOf(inputs[i] ?? ''), run.stdout);
      }
    }
    return task.tests.map((t, i) => {
      const output = t.output ?? printed.get(i);
      return {
        input: inputs[i] ?? '',
        sample: t.sample,
        ...(output === undefined ? {} : { output }),
      };
    });
  }
}

function programProblem(code: string): Feedback | undefined {
  if (!code.trim()) return { code: 'no_program', message: 'Write a program first.' };
  const bytes = Buffer.byteLength(code, 'utf8');
  if (bytes > CODE_LIMITS.codeBytes)
    return {
      code: 'too_long',
      message: `Your program is ${(bytes / 1024).toFixed(1)} KB; it can be at most ${CODE_LIMITS.codeBytes / 1024} KB.`,
    };
  return undefined;
}

/** A sample shows everything; a hidden test only whether it passed and why not. */
function report(
  test: PreparedCodeTest,
  run: TestRun | undefined,
  compare: Code['compare'],
): CodeTestReport {
  const status = run?.status ?? 'skipped';
  const failure: CodeTestFailure | undefined =
    status !== 'ok'
      ? status
      : sameOutput(run?.stdout ?? '', test.output ?? '', compare)
        ? undefined
        : 'wrong_output';
  const shown = test.sample
    ? {
        input: test.input,
        expected: test.output ?? '',
        got: run?.stdout ?? '',
        stderr: run?.stderr ?? '',
      }
    : {};
  return {
    sample: test.sample,
    passed: failure === undefined,
    ...(failure ? { failure } : {}),
    ms: run?.ms ?? 0,
    ...shown,
  };
}

const FAILURE_WORDS: Record<CodeTestFailure, string> = {
  wrong_output: 'printed something else',
  error: 'stopped with an error',
  timeout: `ran longer than ${CODE_LIMITS.testMs / 1000} s`,
  memory: `used more than ${CODE_LIMITS.memoryMb} MB`,
  output_limit: `printed more than ${CODE_LIMITS.outputBytes / 1024} KB`,
  skipped: 'was not reached in time',
};

function failedFeedback(tests: readonly CodeTestReport[], passed: number): Feedback {
  const first = tests.findIndex((t) => !t.passed);
  const t = tests[first];
  const which = t?.sample ? `Sample test ${first + 1}` : `Hidden test ${first + 1}`;
  return {
    code: 'tests_failed',
    message: `${passed} of ${tests.length} tests passed. ${which} ${t?.failure ? FAILURE_WORDS[t.failure] : 'failed'}.`,
    tests,
  };
}

function lastLine(text: string): string {
  const lines = text.trim().split('\n');
  return lines[lines.length - 1] ?? '';
}
