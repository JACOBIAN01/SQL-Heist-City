/** One thing to wind down when the process is asked to stop. */
export interface ShutdownStep {
  readonly name: string;
  run(): Promise<void> | void;
}

export interface ShutdownOptions {
  /** Default: SIGTERM (Kubernetes, Docker) and SIGINT (Ctrl+C). */
  readonly signals?: readonly NodeJS.Signals[];
  /** The whole wind-down must fit in this, or the process exits anyway (code 1). Default 20 s. */
  readonly timeoutMs?: number;
  readonly exit?: (code: number) => void;
  readonly on?: (signal: NodeJS.Signals, listener: () => void) => void;
  readonly log?: {
    info(message: string, meta?: Record<string, unknown>): void;
    error(message: string, meta?: Record<string, unknown>): void;
  };
}

/**
 * Stops the process cleanly on SIGTERM: the steps run in order (stop taking players, tell the
 * connected ones the server is restarting, close the sandboxes and the database), then it
 * exits 0. A step that fails is logged and the rest still run. If it all takes longer than the
 * timeout, or a second signal arrives, it exits at once with 1. Kubernetes sends SIGTERM before
 * a pod is replaced and kills it after `terminationGracePeriodSeconds`, so the timeout sits
 * below that.
 *
 * Pattern: Command list — Why: each service hands over its own steps, so the order and the
 * error handling live in one tested place instead of being repeated in two entry points.
 */
export function installGracefulShutdown(
  steps: () => readonly ShutdownStep[],
  options: ShutdownOptions = {},
): { shutdown(reason: string): Promise<void> } {
  const exit = options.exit ?? ((code: number) => process.exit(code));
  const on =
    options.on ?? ((signal: NodeJS.Signals, listener: () => void) => process.on(signal, listener));
  const timeoutMs = options.timeoutMs ?? 20_000;
  let started: Promise<void> | undefined;

  const shutdown = (reason: string): Promise<void> => {
    if (started) {
      options.log?.error('second stop signal: exiting now', { reason });
      exit(1);
      return started;
    }
    options.log?.info('shutting down', { reason });
    const timer = setTimeout(() => {
      options.log?.error('shutdown took too long: exiting', { timeoutMs });
      exit(1);
    }, timeoutMs);
    timer.unref?.();
    started = (async () => {
      for (const step of steps()) {
        try {
          await step.run();
        } catch (err) {
          options.log?.error('shutdown step failed', { step: step.name, err });
        }
      }
      clearTimeout(timer);
      options.log?.info('shut down cleanly');
      exit(0);
    })();
    return started;
  };

  for (const signal of options.signals ?? (['SIGTERM', 'SIGINT'] as const))
    on(signal, () => void shutdown(signal));
  return { shutdown };
}
