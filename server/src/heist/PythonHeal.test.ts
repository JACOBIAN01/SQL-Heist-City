import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMBAT_SETTINGS,
  DEFAULT_HEIST_SETTINGS,
  DEFAULT_MATCH_SETTINGS,
  HEIST_MAP,
  PROTOCOL_VERSION,
  classInputSchema,
  questionTemplateSchema,
  type ClassRecord,
} from '@heist/shared';
import { sampleQuestion } from '@heist/shared/fixtures';
import { classMatchConfig } from '../classes/ClassMatchConfig';
import type { CodeRunner } from '../code/CodeRunner';
import { LocalPythonRunner, hasLocalPython } from '../code/LocalPythonRunner';
import { PistonRunner } from '../code/PistonRunner';
import { buildChallengeStack } from '../composition';
import { testContent } from '../content/testing';
import { Match } from '../game/Match';
import { FakeConnection } from '../game/testing';
import { InProcessSandboxRunner } from '../sql/SandboxRunner';

// Phase 52.9: a hurt student in a class match asks for a heal, gets the Python question the
// teacher released, and is healed for a right program. The whole server path with real Python:
// the sealed runner when CI provides one (SEALED_RUNNER_URL), else this machine's python3 (only
// this test's own programs run, so the local runner is fine here; it is not a sandbox).
const sealed = process.env.SEALED_RUNNER_URL;

const shout = (() => {
  const file = new URL('../../../content/questions/code-python.json', import.meta.url);
  const { questions } = JSON.parse(readFileSync(file, 'utf8')) as {
    questions: { slug: string }[];
  };
  return questionTemplateSchema.parse(questions.find((q) => q.slug === 'py-t1-shout'));
})();

const record: ClassRecord = {
  ...classInputSchema.parse({ name: '9B', banksOpen: [1], roundMinutes: 15 }),
  id: 1,
  code: 'PYHEAL',
  ownerUserId: null,
  locked: false,
  archived: false,
  archivedAt: null,
  consent: null,
  createdAt: '',
  updatedAt: '',
};

async function setup() {
  const real: CodeRunner = sealed ? new PistonRunner(sealed) : new LocalPythonRunner();
  // Coding questions are handed out once the runner has answered its first check.
  let checked!: () => void;
  const ready = new Promise<void>((resolve) => (checked = resolve));
  const runner: CodeRunner = {
    run: (request) => real.run(request),
    probe: async () => {
      const ok = await real.probe();
      checked();
      return ok;
    },
  };
  // Question 1 is SQL, question 2 the Python one; the class released only the Python one, for heals.
  const stack = buildChallengeStack(
    testContent([questionTemplateSchema.parse(sampleQuestion), shout]),
    { sandbox: new InProcessSandboxRunner(), matchSeed: 'python-heal', codeRunner: runner },
  );
  await ready;
  await new Promise((r) => setImmediate(r));
  const match = new Match({
    map: HEIST_MAP,
    settings: DEFAULT_MATCH_SETTINGS,
    combat: { ...DEFAULT_COMBAT_SETTINGS, spawnProtectionSec: 0 },
    heist: { ...DEFAULT_HEIST_SETTINGS, roundMinutes: 15 },
    challenges: stack.handler,
    classConfig: classMatchConfig(record, [{ questionId: 2, usage: 'heal' }]),
  });
  const connection = new FakeConnection();
  const joined = match.join(PROTOCOL_VERSION, 'Ana', connection);
  if (!joined.ok) throw new Error('join failed');
  const send = (m: object) => match.receiveJson(joined.player.id, JSON.stringify(m));
  const waitFor = async <T>(read: () => T | undefined): Promise<T> => {
    for (let i = 0; i < 400; i++) {
      const found = read();
      if (found !== undefined) return found;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('timed out');
  };
  return { stack, connection, send, waitFor, player: joined.player };
}

describe.skipIf(!sealed && !hasLocalPython())('healing with a Python question (52.9)', () => {
  it('a hurt student in a class solves the released Python question and is healed', async () => {
    const { stack, connection, send, waitFor, player } = await setup();
    try {
      player.hp = 40;

      send({ t: 'challenge_request', ref: 1, rewardKey: 'heal:small' });
      const issued = await waitFor(() => connection.jsonOf('challenge')[0]);
      if (!issued.result.ok) throw new Error(`refused: ${issued.result.reason}`);
      const { id, story, task } = issued.result.challenge;
      expect(task).toMatchObject({ kind: 'code', language: 'python', starter: 'word = input()\n' });
      // The teacher's solution never reaches the student.
      expect(JSON.stringify(issued)).not.toContain('.join(');
      const times = Number(/\*\*(\d+)\*\* times/.exec(story)?.[1]);
      expect(times).toBeGreaterThan(1);

      // Run the starter: the sample fails, nothing is graded and nobody is healed.
      send({
        t: 'challenge_run',
        ref: 2,
        challengeId: id,
        sql: '',
        answer: { code: 'word = input()\n' },
      });
      const ran = await waitFor(() => connection.jsonOf('challenge_preview')[0]);
      expect(ran.result).toMatchObject({ ok: true, tests: [{ sample: true, passed: false }] });
      expect(player.hp).toBe(40);

      send({
        t: 'challenge_submit',
        ref: 3,
        challengeId: id,
        sql: '',
        answer: { code: `word = input()\nprint(" ".join([word.upper()] * ${times}))\n` },
      });
      const graded = await waitFor(() => connection.jsonOf('challenge_result')[0]);
      expect(graded.result).toMatchObject({ status: 'correct', rewardKey: 'heal:small' });
      expect(player.hp).toBeGreaterThan(40);
    } finally {
      await stack.close();
    }
  }, 30_000);
});
