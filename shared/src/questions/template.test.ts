import { describe, expect, it } from 'vitest';
import { sampleCodeQuestion, sampleQuestion } from './fixtures';
import {
  codePlaceholderNames,
  placeholderNames,
  questionTemplateSchema,
  type QuestionTemplateInput,
} from './template';

function parse(overrides: Partial<QuestionTemplateInput>) {
  return questionTemplateSchema.safeParse({ ...sampleQuestion, ...overrides });
}

function messages(result: ReturnType<typeof parse>): string[] {
  return result.success ? [] : result.error.issues.map((i) => i.message);
}

describe('questionTemplateSchema', () => {
  it('accepts the documented sample and fills defaults', () => {
    const q = questionTemplateSchema.parse(sampleQuestion);
    expect(q.order_matters).toBe(false);
    expect(q.compare).toEqual({ names: false, case: true });
    expect(q.allow_empty).toBe(false);
    expect(q.enabled).toBe(true);
    const id = q.data_gen.employees?.columns.id;
    expect(id).toEqual({ kind: 'serial', start: 1 });
  });

  it('rejects placeholders with no matching param', () => {
    const r = parse({ story_md: 'Find {missing}' });
    expect(messages(r)).toContain('placeholder {missing} has no matching entry in params');
  });

  it('rejects foreign keys to tables generated later', () => {
    const r = parse({
      data_gen: {
        accounts: { rows: 5, columns: { owner_id: { kind: 'fk', table: 'owners', column: 'id' } } },
        owners: { rows: 5, columns: { id: { kind: 'serial' } } },
      },
    });
    expect(messages(r)[0]).toMatch(/fk owners\.id must reference/);
  });

  it('accepts foreign keys to earlier tables', () => {
    const r = parse({
      data_gen: {
        owners: { rows: 5, columns: { id: { kind: 'serial' } } },
        accounts: { rows: 5, columns: { owner_id: { kind: 'fk', table: 'owners', column: 'id' } } },
      },
    });
    expect(r.success).toBe(true);
  });

  it.each([
    ['non-kebab slug', { slug: 'Bad Slug' }],
    ['tier out of range', { tier: 6 }],
    ['no topics', { topic: [] }],
    ['unsafe table name', { data_gen: { 'x; DROP': { rows: 1, columns: {} } } }],
    ['inverted row range', { data_gen: { t: { rows: [9, 2], columns: {} } } }],
    [
      'inverted int range',
      { data_gen: { t: { rows: 1, columns: { n: { kind: 'int', min: 5, max: 1 } } } } },
    ],
    [
      'weights length mismatch',
      {
        data_gen: {
          t: { rows: 1, columns: { c: { kind: 'pick', from: ['a', 'b'], weights: [1] } } },
        },
      },
    ],
  ] as const)('rejects %s', (_label, overrides) => {
    expect(parse(overrides as Partial<QuestionTemplateInput>).success).toBe(false);
  });
});

describe('placeholderNames', () => {
  it('finds plain and |sql placeholders', () => {
    expect(placeholderNames('a {x} b {y|sql} {x}')).toEqual(['x', 'y', 'x']);
  });
});

describe('coding questions (52.1)', () => {
  const code = sampleCodeQuestion.task as Extract<QuestionTemplateInput['task'], { kind: 'code' }>;
  const withCode = (over: Partial<typeof code>, top: Partial<QuestionTemplateInput> = {}) =>
    questionTemplateSchema.safeParse({ ...sampleCodeQuestion, ...top, task: { ...code, ...over } });
  const errors = (r: ReturnType<typeof withCode>) =>
    r.success ? [] : r.error.issues.map((i) => i.message);

  it('accepts a program with no tables, and fills its defaults', () => {
    const q = questionTemplateSchema.parse(sampleCodeQuestion);
    expect(q.schema_sql).toBe('');
    expect(q.data_gen).toEqual({});
    expect(q.task).toMatchObject({ kind: 'code', language: 'python', compare: 'lines' });
    if (q.task.kind !== 'code') throw new Error('not a code task');
    expect(q.task.tests.map((t) => t.sample)).toEqual([true, false, false]);
  });

  it('needs a sample test for Run and a hidden one so printing the samples is not enough', () => {
    expect(errors(withCode({ tests: [{ input: '1' }, { input: '2' }] }))).toContain(
      'at least one test must be a sample, so Run has something to check',
    );
    expect(
      errors(
        withCode({
          tests: [
            { input: '1', sample: true },
            { input: '2', sample: true },
          ],
        }),
      ),
    ).toContain('at least one test must be hidden, so a program cannot just print the samples');
  });

  it('has no tables or reference query', () => {
    expect(errors(withCode({}, { schema_sql: 'CREATE TABLE t(a INT);' }))).toContain(
      'a coding question has no tables or reference query',
    );
  });

  it('checks placeholders: {name} in test inputs, {{name}} in code, and leaves Python braces alone', () => {
    expect(
      errors(withCode({ tests: [{ input: '{nope}', sample: true }, { input: '1' }] })),
    ).toContain('placeholder {nope} has no matching entry in params');
    expect(errors(withCode({ solution: 'print({{nope}})' }))).toContain(
      'placeholder {{nope}} has no matching entry in params',
    );
    expect(withCode({ solution: 'x = {1: 2}\nprint(f"{x}", {{limit}})' }).success).toBe(true);
    expect(codePlaceholderNames('print(f"{a}", {{b}})')).toEqual(['b']);
  });

  it('takes the output of a test that changes per student from the solution', () => {
    expect(
      errors(
        withCode({ tests: [{ input: '{limit}', output: '1', sample: true }, { input: '1' }] }),
      ),
    ).toContain(
      'an input that changes per student takes its output from the solution: leave output out',
    );
  });

  it('still needs tables for a SQL question', () => {
    expect(messages(parse({ schema_sql: '' }))).toContain(
      'a SQL question needs its tables (schema_sql)',
    );
  });
});
