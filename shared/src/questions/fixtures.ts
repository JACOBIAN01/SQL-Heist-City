import type { QuestionTemplateInput } from './template';

/** The sample question from docs/questions.md. Used by tests across workspaces. */
export const sampleQuestion: QuestionTemplateInput = {
  slug: 'emp-high-earners-dept',
  tier: 1,
  topic: ['select', 'where'],
  title: 'Payroll Leak',
  rcsbe: 'S',
  bloom: 'apply',
  story_md: 'List the names of employees in **{dept}** who earn more than **{min_salary}**.',
  schema_sql:
    'CREATE TABLE employees(id INTEGER PRIMARY KEY, name TEXT, dept TEXT, salary INTEGER);',
  data_gen: {
    employees: {
      rows: [30, 60],
      columns: {
        id: { kind: 'serial' },
        name: { kind: 'pick', from: 'first_names' },
        dept: { kind: 'pick', from: ['Teller', 'Security', 'Audit', 'IT'] },
        salary: { kind: 'int', min: 2000, max: 9000, step: 100 },
      },
    },
  },
  params: {
    dept: { kind: 'pick', from: ['Teller', 'Security', 'Audit', 'IT'] },
    min_salary: { kind: 'int', min: 3000, max: 6000, step: 500 },
  },
  reference_sql: 'SELECT name FROM employees WHERE dept = {dept|sql} AND salary > {min_salary};',
  hints: [{ text: 'Combine two conditions with AND.', cost: 0.05 }],
};

/** A coding question (Phase 52): count the vault codes above a limit that differs per student. */
export const sampleCodeQuestion: QuestionTemplateInput = {
  slug: 'count-big-codes',
  tier: 1,
  topic: ['loops'],
  title: 'Count the Big Codes',
  rcsbe: 'B',
  bloom: 'apply',
  story_md:
    'The first line is how many vault codes follow; each later line is one code. Print how many codes are above **{limit}**.',
  params: { limit: { kind: 'int', min: 40, max: 60, step: 5 } },
  task: {
    kind: 'code',
    language: 'python',
    starter: 'n = int(input())\ncodes = [int(input()) for _ in range(n)]\n',
    solution:
      'n = int(input())\ncodes = [int(input()) for _ in range(n)]\nprint(sum(1 for c in codes if c > {{limit}}))\n',
    tests: [
      { input: '3\n10\n99\n70', sample: true },
      { input: '1\n{limit}' },
      { input: '0', output: '0' },
    ],
  },
  hints: [{ text: 'Count with a loop and an if.', cost: 0.05 }],
};
