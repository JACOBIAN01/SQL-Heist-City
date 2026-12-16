import { monitorEventLoopDelay } from 'node:perf_hooks';
import {
  DEFAULT_CHALLENGE_SETTINGS,
  SeededRng,
  seedOf,
  type GameMap,
  type QuestionTemplate,
} from '@heist/shared';
import { ChallengeService } from '../challenges/ChallengeService';
import { QuestionSelector } from '../challenges/QuestionSelector';
import type { CodeRunner } from '../code/CodeRunner';
import { WatchedCodeRunner } from '../code/WatchedCodeRunner';
import { StaticSettings } from '../config/SettingsReader';
import { GameLoop } from '../game/GameLoop';
import { InMemoryQuestionRepository } from '../questions/InMemoryQuestionRepository';
import { Grader } from '../sql/Grader';
import { InProcessSandboxRunner } from '../sql/SandboxRunner';
import { builtInDatasets } from '../variants/datasets';
import { renderCode } from '../variants/render';
import { VariantBuilder } from '../variants/VariantBuilder';
import { startBotMatch } from './HeadlessBench';
import { summarise, type Summary } from './percentiles';

export interface CodeLoadOptions {
  /** Where programs run: the real Piston in CI, the machine's Python in a local test. */
  readonly runner: CodeRunner;
  /** Coding questions to hand out (the shipped ones). */
  readonly questions: readonly QuestionTemplate[];
  /** Students submitting, and as many bots playing in the match beside them. */
  readonly players: number;
  readonly seconds: number;
  /**
   * Each student presses Run or Submit about this often (seconds, ±50%). Writing or fixing a
   * program takes far longer than 10 s, so 10 is a ceiling on a real class, not an average.
   */
  readonly everySec: number;
  readonly map: GameMap;
  readonly seed?: string;
  /** Seconds of the match alone first, to compare the tick with and without grading. */
  readonly quietSeconds?: number;
}

export interface CodeLoadResult {
  readonly players: number;
  readonly seconds: number;
  /** Time inside `Match.step()`, with programs being graded beside it. */
  readonly tickMs: Summary;
  /** The same before any student started: what the match costs on its own on this machine. */
  readonly quietTickMs: Summary;
  /** How late the event loop ran its timers: grading must not hold the game up. */
  readonly loopDelayMs: { readonly p99: number; readonly max: number };
  /** Opening a question (runs the teacher's solution on the student's inputs once). */
  readonly issueMs: Summary;
  /** Run: the sample tests. */
  readonly runMs: Summary;
  /** Submit: every test, graded. */
  readonly submitMs: Summary;
  readonly correct: number;
  /** Anything that did not come back as it should (a right program not passing, "unavailable"…). */
  readonly failures: Readonly<Record<string, number>>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));

/**
 * The Phase 52.9 load test: a match of bots ticking at its real rate while every student works a
 * Python question through the real challenge service: open it, Run a wrong program, Submit it,
 * then Submit the right one. Only the runner is swapped. Measures the tick and how long each
 * student waits for an answer.
 */
export async function runCodeLoad(options: CodeLoadOptions): Promise<CodeLoadResult> {
  const seed = options.seed ?? 'code-load';
  const repo = new InMemoryQuestionRepository();
  for (const q of options.questions) repo.create(q, null);
  const runner = new WatchedCodeRunner(options.runner);
  if (!(await runner.probe())) throw new Error('the code runner does not answer');
  const variants = new VariantBuilder(builtInDatasets);
  const service = new ChallengeService({
    matchSeed: seed,
    selector: new QuestionSelector(repo, (kind) => kind !== 'code' || runner.available),
    variants,
    grader: new Grader(new InProcessSandboxRunner()),
    // The students set the pace here, so the game's own cooldowns and lockouts are off.
    settings: new StaticSettings({
      ...DEFAULT_CHALLENGE_SETTINGS,
      lockoutSec: 0,
      runCooldownMs: 0,
      submitCooldownMs: 0,
      requestCooldownMs: 0,
    }),
    codeRunner: runner,
  });

  const bots = startBotMatch({
    players: options.players,
    map: options.map,
    seconds: options.seconds,
    fireRate: 0.1,
    seed,
  });
  // Warm up (the first ticks compile the code), then measure the match alone, then with grading.
  for (let t = 0; t < 2 * bots.settings.tickRate; t++) {
    bots.feed();
    bots.match.step();
  }
  const quietTickMs: number[] = [];
  const tickMs: number[] = [];
  let ticks = quietTickMs;
  const loop = new GameLoop(1000 / bots.settings.tickRate, () => {
    bots.feed();
    const started = performance.now();
    bots.match.step();
    ticks.push(performance.now() - started);
  });
  const lag = monitorEventLoopDelay({ resolution: 10 });

  const issueMs: number[] = [];
  const runMs: number[] = [];
  const submitMs: number[] = [];
  const failures: Record<string, number> = {};
  const fail = (what: string) => (failures[what] = (failures[what] ?? 0) + 1);
  let correct = 0;
  const timed = async <T>(into: number[], work: () => Promise<T>): Promise<T> => {
    const started = performance.now();
    const result = await work();
    into.push(performance.now() - started);
    return result;
  };

  let deadline = Infinity;
  const student = async (i: number) => {
    const player = `student-${i}`;
    const rng = new SeededRng(seedOf(seed, 'student', i));
    // No wait runs past the end: the test stops when its time is up.
    const wait = (ms: number) => sleep(Math.min(ms, deadline - performance.now()));
    const pause = () => wait(options.everySec * 1000 * (0.5 + rng.next()));
    const going = () => performance.now() < deadline;
    // Students open their first question over the first interval, not all in one tick.
    await wait(rng.next() * options.everySec * 1000);
    for (let round = 0; going(); round++) {
      const template = options.questions[(i + round * 7) % options.questions.length];
      if (!template) return;
      const variantSeed = `${seed}/${i}/${round}`;
      const issued = await timed(issueMs, () =>
        service.issue({
          player,
          rewardKey: 'heal:small',
          fixed: { slug: template.slug, seed: variantSeed },
        }),
      );
      if (!issued.ok) {
        fail(`issue: ${issued.reason}`);
        await pause();
        continue;
      }
      // What this student's right and wrong programs are (the server never sends the solution).
      if (template.task.kind !== 'code')
        throw new Error(`${template.slug} is not a coding question`);
      const { params } = variants.build(template, variantSeed);
      const right = { code: renderCode(template.task.solution, params) };
      const wrong = { code: renderCode(template.task.starter, params) };
      const id = issued.challenge.id;

      await pause();
      if (!going()) return;
      const ran = await timed(runMs, () => service.run(player, id, '', wrong));
      if (!ran.ok) fail(`run: ${ran.reason}`);

      await pause();
      if (!going()) return;
      const missed = await timed(submitMs, () => service.submit(player, id, '', wrong));
      if (missed.status !== 'wrong') fail(`starter: ${missed.status}`);

      await pause();
      if (!going()) return;
      const solved = await timed(submitMs, () => service.submit(player, id, '', right));
      if (solved.status === 'correct') correct++;
      else fail(`solution: ${solved.status}${'reason' in solved ? ` ${solved.reason}` : ''}`);
    }
  };

  loop.start();
  try {
    await sleep((options.quietSeconds ?? 5) * 1000);
    ticks = tickMs;
    lag.enable();
    deadline = performance.now() + options.seconds * 1000;
    await Promise.all(Array.from({ length: options.players }, (_, i) => student(i)));
  } finally {
    loop.stop();
    lag.disable();
  }
  return {
    players: options.players,
    seconds: options.seconds,
    tickMs: summarise(tickMs),
    quietTickMs: summarise(quietTickMs),
    loopDelayMs: { p99: lag.percentile(99) / 1e6, max: lag.max / 1e6 },
    issueMs: summarise(issueMs),
    runMs: summarise(runMs),
    submitMs: summarise(submitMs),
    correct,
    failures,
  };
}

/** One readable block for the console and the CI log. */
export function formatCodeLoad(r: CodeLoadResult): string {
  const line = (name: string, s: Summary) =>
    `${name.padEnd(8)} n=${String(s.count).padStart(4)}  p50 ${s.p50.toFixed(0).padStart(5)} ms  ` +
    `p95 ${s.p95.toFixed(0).padStart(5)} ms  max ${s.max.toFixed(0).padStart(5)} ms`;
  const failed = Object.entries(r.failures);
  return [
    `${r.players} students submitting Python beside ${r.players} bots for ${r.seconds} s`,
    `tick     p50 ${r.tickMs.p50.toFixed(2)} ms  p95 ${r.tickMs.p95.toFixed(2)} ms  max ${r.tickMs.max.toFixed(2)} ms` +
      `  (event loop late by p99 ${r.loopDelayMs.p99.toFixed(1)} ms, max ${r.loopDelayMs.max.toFixed(1)} ms)`,
    `  alone  p50 ${r.quietTickMs.p50.toFixed(2)} ms  p95 ${r.quietTickMs.p95.toFixed(2)} ms  max ${r.quietTickMs.max.toFixed(2)} ms` +
      '  (the match before any student started)',
    line('open', r.issueMs),
    line('run', r.runMs),
    line('submit', r.submitMs),
    `solved ${r.correct}; ${failed.length ? `went wrong: ${failed.map(([k, n]) => `${k} ×${n}`).join(', ')}` : 'nothing went wrong'}`,
  ].join('\n');
}
