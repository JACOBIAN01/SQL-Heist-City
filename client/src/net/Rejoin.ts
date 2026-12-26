import { CLOSE_IDLE } from '@heist/shared';

/**
 * Close codes that mean the connection broke, not that the server turned this player away: going
 * away, no code at all, cut off, server error, server restarting, too slow, and not heard from.
 * Everything else (match full, removed by the teacher, signed in somewhere else…) stands.
 */
const BROKEN: ReadonlySet<number | undefined> = new Set([
  undefined,
  1001,
  1005,
  1006,
  1011,
  1012,
  1013,
  CLOSE_IDLE,
]);

export const isBroken = (code: number | undefined): boolean => BROKEN.has(code);

export type RejoinState =
  /** The server does not answer yet. */
  | { readonly kind: 'waiting' }
  /** It does: back in this many seconds. */
  | { readonly kind: 'countdown'; readonly seconds: number }
  /** It did not come back, or coming back did not help. */
  | { readonly kind: 'gaveUp' };

export interface RejoinDeps {
  /** Whether the page and the game server both answer. */
  readonly reachable: () => Promise<boolean>;
  readonly reload: () => void;
  readonly show: (state: RejoinState) => void;
  readonly storage: Pick<Storage, 'getItem' | 'setItem'>;
  readonly now?: () => number;
  readonly random?: () => number;
}

/** When this tab last rejoined (ms, a list). */
const KEY = 'heist:rejoins';
/** This many within this time and rejoining is no cure: say so instead of going round for ever. */
const MOST = 3;
const WITHIN_MS = 3 * 60_000;
const COUNTDOWN_S = 3;
/** A whole class loses the server in the same moment: they come back spread over this long (s). */
const SPREAD_S = 3;
/** Waits between questions to the server (ms); the last one repeats. */
const WAITS_MS: readonly number[] = [1000, 2000, 3000, 5000];
const GIVE_UP_MS = 5 * 60_000;

/**
 * Brings a player back after the connection broke: waits until the server answers, counts down,
 * and starts the page afresh.
 * Why afresh and not a new socket: the server keeps the seat and the browser the half-written
 * answer, the match may have moved to another port or the game to a new version while it was away,
 * and it is one way to load everything instead of two (as when the graphics chip is lost).
 */
export class Rejoin {
  private started = false;
  private readonly now: () => number;

  constructor(private readonly deps: RejoinDeps) {
    this.now = deps.now ?? (() => Date.now());
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    const { show, reachable } = this.deps;
    if (this.recent() === undefined) return show({ kind: 'gaveUp' });
    show({ kind: 'waiting' });
    const since = this.now();
    for (let i = 0; ; i++) {
      await sleep(WAITS_MS[Math.min(i, WAITS_MS.length - 1)] as number);
      if (await reachable().catch(() => false)) break;
      if (this.now() - since > GIVE_UP_MS) return show({ kind: 'gaveUp' });
    }
    const spread = Math.floor((this.deps.random ?? Math.random)() * (SPREAD_S + 1));
    for (let seconds = COUNTDOWN_S + spread; seconds > 0; seconds--) {
      show({ kind: 'countdown', seconds });
      await sleep(1000);
    }
    if (this.remember()) this.deps.reload();
    else show({ kind: 'gaveUp' });
  }

  /** The rejoins that still count; undefined when there were too many, or no telling. */
  private recent(): number[] | undefined {
    try {
      const all = JSON.parse(this.deps.storage.getItem(KEY) ?? '[]') as unknown;
      const times = Array.isArray(all) ? all.filter((t) => typeof t === 'number') : [];
      const recent = times.filter((t) => this.now() - t < WITHIN_MS);
      return recent.length < MOST ? recent : undefined;
    } catch {
      return undefined; // Storage blocked: no telling whether it helps.
    }
  }

  private remember(): boolean {
    const recent = this.recent();
    if (!recent) return false;
    try {
      this.deps.storage.setItem(KEY, JSON.stringify([...recent, this.now()]));
      return true;
    } catch {
      return false;
    }
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Asks an address for a sign of life. The page itself counts too: reloading into nothing is final. */
export async function answers(
  urls: readonly string[],
  doFetch: typeof fetch = (...a) => fetch(...a),
): Promise<boolean> {
  const replies = await Promise.all(
    urls.map((url) => doFetch(url, { cache: 'no-store', signal: AbortSignal.timeout(5000) })),
  );
  return replies.every((r) => r.ok);
}
