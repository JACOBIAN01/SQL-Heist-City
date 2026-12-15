import type { CodeLanguage } from '@heist/shared';

/** How one test of a program ended (Phase 52.2). */
export type TestRunStatus = 'ok' | 'error' | 'timeout' | 'memory' | 'output_limit' | 'skipped';

export interface TestRun {
  readonly status: TestRunStatus;
  /** What the program printed, cut at the output limit. */
  readonly stdout: string;
  /** The end of what it wrote to standard error (a traceback). */
  readonly stderr: string;
  readonly ms: number;
}

export interface CodeRunRequest {
  readonly language: CodeLanguage;
  readonly code: string;
  /** One run per input, in order. */
  readonly inputs: readonly string[];
}

/** The runner could not be reached or answered nonsense: nothing was judged. */
export class CodeRunnerUnavailable extends Error {
  override readonly name = 'CodeRunnerUnavailable';
}

/**
 * Runs a student's program on a list of inputs, somewhere sealed off from the game server.
 *
 * Pattern: Strategy (port and adapters) — Why: the challenge service asks "run this on these
 * inputs" without knowing about Piston, so tests use an in-memory runner and another sandbox
 * could replace Piston without touching grading.
 */
export interface CodeRunner {
  /** Throws `CodeRunnerUnavailable` when nothing could be run. */
  run(request: CodeRunRequest): Promise<TestRun[]>;
  /** Whether the runner answers and has every language installed; never throws. */
  probe(): Promise<boolean>;
}
