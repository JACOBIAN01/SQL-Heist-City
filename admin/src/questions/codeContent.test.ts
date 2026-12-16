import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LocalPythonRunner, hasLocalPython } from '@heist/server/code/LocalPythonRunner';
import { Grader } from '@heist/server/sql/Grader';
import { InProcessSandboxRunner } from '@heist/server/sql/SandboxRunner';
import { builtInDatasets } from '@heist/server/variants/datasets';
import { VariantBuilder } from '@heist/server/variants/VariantBuilder';
import { ContentValidator } from './ContentValidator';
import { QuestionTester } from './QuestionTester';

// The shipped Python questions (52.7), with their solutions and starters really run. Until a
// sealed runner is part of CI this uses the machine's own Python: these are the project's own
// programs, never a student's. The 100-seed gate (npm run questions:validate) covers anti-copy.
const file = fileURLToPath(new URL('../../../content/questions/code-python.json', import.meta.url));
const questions = (
  JSON.parse(readFileSync(file, 'utf8')) as {
    questions: { slug: string; tier: number; topic: string[] }[];
  }
).questions;

describe.skipIf(!hasLocalPython())('the starter Python questions (52.7)', () => {
  const validator = new ContentValidator(
    new QuestionTester(
      new VariantBuilder(builtInDatasets),
      new Grader(new InProcessSandboxRunner()),
      undefined,
      new LocalPythonRunner(),
    ),
    { seeds: 5, minDifferentAnswerRate: 0, exampleSeeds: 0, slowMs: 60_000, programSeeds: 5 },
  );

  it('has four questions per tier and per topic', () => {
    const all = questions;
    for (const tier of [1, 2, 3, 4, 5]) expect(all.filter((q) => q.tier === tier)).toHaveLength(4);
    const topics = ['strings', 'lists', 'dicts', 'sorting', 'recursion'];
    for (const t of topics)
      expect(all.filter((q) => q.topic.includes(`python-${t}`))).toHaveLength(4);
  });

  it('every solution passes its tests and every starter fails one, on five students', async () => {
    // Four at a time: enough to be quick, without starving timing tests running beside it.
    const reports: Awaited<ReturnType<ContentValidator['validate']>>[] = [];
    for (let i = 0; i < questions.length; i += 4)
      reports.push(
        ...(await Promise.all(
          questions.slice(i, i + 4).map((q) => validator.validate([{ name: q.slug, data: [q] }])),
        )),
      );
    const problems = reports.flatMap((r) => r.problems.map((p) => `${p.slug}: ${p.message}`));
    expect(problems).toEqual([]);
    expect(reports.reduce((n, r) => n + r.questions, 0)).toBe(20);
  }, 120_000);
});
