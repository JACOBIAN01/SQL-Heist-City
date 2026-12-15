import {
  CodeRunnerUnavailable,
  type CodeRunner,
  type CodeRunRequest,
  type TestRun,
} from './CodeRunner';

export interface RunnerLogger {
  warn(message: string, meta?: Record<string, unknown>): void;
}

/** How often a runner is asked whether it is up (and again soon after it failed). */
export const RUNNER_CHECK_MS = 30_000;

/**
 * Knows, without waiting, whether the code runner is up: it asks the runner on a timer and
 * learns from every run.
 *
 * Pattern: Decorator — Why: the question picker must decide on the spot whether coding questions
 * can be handed out. Wrapping any runner keeps that bookkeeping out of the Piston client and the
 * fake, and grading still sees a plain CodeRunner.
 */
export class WatchedCodeRunner implements CodeRunner {
  private up = false;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly inner: CodeRunner,
    private readonly logger?: RunnerLogger,
  ) {}

  /** Whether the last check or run worked: coding questions are handed out only then. */
  get available(): boolean {
    return this.up;
  }

  /** Checks now and every `everyMs` after, until `stop`. */
  start(everyMs = RUNNER_CHECK_MS): Promise<boolean> {
    this.stop();
    this.timer = setInterval(() => void this.probe(), everyMs);
    this.timer.unref?.();
    return this.probe();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  async probe(): Promise<boolean> {
    let ok: boolean;
    try {
      ok = await this.inner.probe();
    } catch {
      ok = false;
    }
    this.mark(ok);
    return ok;
  }

  async run(request: CodeRunRequest): Promise<TestRun[]> {
    try {
      const runs = await this.inner.run(request);
      this.mark(true);
      return runs;
    } catch (err) {
      if (err instanceof CodeRunnerUnavailable) this.mark(false, err.message);
      throw err;
    }
  }

  private mark(ok: boolean, why?: string): void {
    if (ok === this.up) return;
    this.up = ok;
    if (ok) this.logger?.warn('code runner is up: coding questions are back in play');
    else this.logger?.warn('code runner is down: coding questions are out of play', { why });
  }
}
