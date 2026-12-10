export interface WaitOptions {
  /** Give up after this long (default 60 s), then throw the last error. */
  readonly timeoutMs?: number;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly onRetry?: (attempt: number, error: Error) => void;
}

/** Wrong password or no such role: waiting will not fix these, so they fail at once. */
const FATAL_CODES = new Set(['28P01', '28000']);

/**
 * Waits until PostgreSQL answers `SELECT 1`. In a cluster the services can start before the
 * database (an in-cluster one still booting, a managed one failing over); without this the first
 * query fails, the process exits and Kubernetes backs off for minutes before trying again.
 * Retries back off from 0.5 s to 5 s.
 */
export async function waitForDatabase(
  db: { query(text: string): Promise<unknown> },
  options: WaitOptions = {},
): Promise<void> {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const deadline = now() + (options.timeoutMs ?? 60_000);
  let delay = 500;
  for (let attempt = 1; ; attempt++) {
    try {
      await db.query('SELECT 1');
      return;
    } catch (err) {
      const error = err as Error & { code?: string };
      if ((error.code && FATAL_CODES.has(error.code)) || now() + delay > deadline) throw error;
      options.onRetry?.(attempt, error);
      await sleep(delay);
      delay = Math.min(delay * 2, 5_000);
    }
  }
}
