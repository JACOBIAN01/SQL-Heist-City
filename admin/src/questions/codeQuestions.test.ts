import { afterEach, describe, expect, it } from 'vitest';
import type { PreviewReport } from '@heist/shared';
import { sampleCodeQuestion } from '@heist/shared/fixtures';
import { FakeCodeRunner } from '@heist/server/code/FakeCodeRunner';
import type { TestRun } from '@heist/server/code/CodeRunner';
import { startAdmin } from '../testing/harness';

type Harness = Awaited<ReturnType<typeof startAdmin>>;
let h: Harness | undefined;
afterEach(() => h?.close());

type Invalid = { error: { message: string; details: { error: string | null }[] } };

// The fixture's task, as the coding task it is.
const codeTask = sampleCodeQuestion.task as { tests: object[]; solution: string };

// Stands in for Python: a program with "c > N" counts the codes above N; anything else prints nothing.
function countAbove(code: string, input: string): Partial<TestRun> {
  const limit = /c > (\d+)/.exec(code)?.[1];
  if (limit === undefined) return { stdout: '' };
  const [n = '0', ...rest] = input.split('\n');
  const codes = rest.slice(0, Number(n)).map(Number);
  return { stdout: `${codes.filter((c) => c > Number(limit)).length}\n` };
}

async function admin(runner?: FakeCodeRunner) {
  h = await startAdmin(runner ? { codeRunner: runner } : {});
  await h.loginAs('t@school.test');
  return h;
}

describe('saving a coding question (52.6)', () => {
  it('saves one whose solution passes and whose starter does not', async () => {
    const runner = new FakeCodeRunner(countAbove);
    const { client } = await admin(runner);
    expect((await client.post('/api/questions', sampleCodeQuestion)).status).toBe(201);
    // Each check ran the solution with a student's value filled in, never the placeholder.
    expect(runner.requests.length).toBeGreaterThan(0);
    expect(runner.requests.every((r) => !r.code.includes('{{'))).toBe(true);
  });

  it('refuses a solution that fails a test whose output was written by hand', async () => {
    const { client } = await admin(new FakeCodeRunner(countAbove));
    const res = await client.post<Invalid>('/api/questions', {
      ...sampleCodeQuestion,
      task: {
        ...codeTask,
        tests: [...codeTask.tests.slice(0, 2), { input: '0', output: '5' }],
      },
    });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('The solution failed on 5 of 5 test seeds');
    expect(res.body.error.details[0]?.error).toContain(
      'the solution does not pass its own tests: 2 of 3 tests passed. Hidden test 3 printed something else.',
    );
  });

  it('refuses a starter that already passes every test', async () => {
    const { client } = await admin(new FakeCodeRunner(countAbove));
    const res = await client.post<Invalid>('/api/questions', {
      ...sampleCodeQuestion,
      task: { ...codeTask, starter: codeTask.solution },
    });
    expect(res.status).toBe(422);
    expect(res.body.error.details[0]?.error).toContain(
      'the starter code already passes every test: students would have nothing to do',
    );
  });

  it('saves unchecked while the runner is down, and says whether one answers', async () => {
    const runner = new FakeCodeRunner(countAbove);
    runner.down = true;
    const { client } = await admin(runner);
    expect((await client.get('/api/questions/code-runner')).body).toEqual({
      configured: true,
      available: false,
    });
    expect((await client.post('/api/questions', sampleCodeQuestion)).status).toBe(201);
    runner.down = false;
    expect((await client.get('/api/questions/code-runner')).body).toEqual({
      configured: true,
      available: true,
    });
  });

  it('says when no runner is set up', async () => {
    const { client } = await admin();
    expect((await client.get('/api/questions/code-runner')).body).toEqual({
      configured: false,
      available: false,
    });
  });

  it('tries a teacher’s program in the preview', async () => {
    const { client } = await admin(new FakeCodeRunner(countAbove));
    const preview = (program: string) =>
      client.post<{ report: PreviewReport }>('/api/questions/preview', {
        template: sampleCodeQuestion,
        seeds: ['a', 'b'],
        studentSql: program,
      });
    // A program written for the first student's limit passes for that student.
    const first = await preview('print(0)');
    const limit = /above \*\*(\d+)\*\*/.exec(first.body.report.seeds[0]?.story ?? '')?.[1];
    expect(limit).toBeDefined();
    const right = await preview(`print(sum(1 for c in codes if c > ${limit}))`);
    expect(right.body.report.seeds[0]?.student?.status).toBe('correct');
    const wrong = await preview('print(0)');
    expect(wrong.body.report.seeds.map((s) => s.student?.status)).toEqual(['wrong', 'wrong']);
    expect(wrong.body.report.seeds[0]?.expected?.columns).toEqual(['test', 'input', 'output']);
  });
});
