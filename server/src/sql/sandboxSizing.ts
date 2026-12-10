/** How big one pool of SQL sandboxes is: slots that run queries, and started spares. */
export interface SandboxSizing {
  readonly size?: number;
  readonly spares?: number;
}

/**
 * Pool size from the environment. Every match thread (the open match and each class room) has
 * its own pool, and by default it is sized from the CPUs Node can see — in a container that is
 * often the whole node, not the pod's limit, so a few class rooms would spawn dozens of ~45 MB
 * processes. `SANDBOX_PROCESSES` and `SANDBOX_SPARES` fix the size per pool. Unset keeps the
 * default; anything but a whole number in range stops the server at start, not mid-class.
 */
export function sandboxSizingFromEnv(env: NodeJS.ProcessEnv): SandboxSizing {
  const size = wholeNumber(env, 'SANDBOX_PROCESSES', 1, 64);
  const spares = wholeNumber(env, 'SANDBOX_SPARES', 0, 16);
  return {
    ...(size === undefined ? {} : { size }),
    ...(spares === undefined ? {} : { spares }),
  };
}

function wholeNumber(
  env: NodeJS.ProcessEnv,
  key: string,
  min: number,
  max: number,
): number | undefined {
  const raw = env[key]?.trim();
  if (!raw) return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(`${key} must be a whole number from ${min} to ${max}, got "${raw}"`);
  return value;
}
