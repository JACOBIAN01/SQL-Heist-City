/** Remembered once somebody had their opening in this browser. */
export const OPENING_KEY = 'heist:opening';
/** The server says nothing when it cannot give one: after this long (s) the match starts as usual. */
const ANSWER_SECONDS = 2;

type Store = Pick<Storage, 'getItem' | 'setItem'> | undefined;

export interface OpeningDeps {
  readonly storage: Store;
  /** Where an opening makes sense at all (a real match, not the tutorial). */
  readonly allowed: boolean;
  readonly ask: () => void;
  /** Shows the way home, or takes it away again. */
  readonly aim: (to: { readonly x: number; readonly z: number } | undefined) => void;
}

/**
 * The client's side of a new player's first minute (Phase 46.1). It asks for the getaway at the
 * first click, so the car never rolls on with nobody at the wheel, and keeps back whatever would
 * talk over it (story scenes) until the cash is home or gone.
 */
export class OpeningRun {
  private state: 'ready' | 'asked' | 'running' | 'over';
  private waited = 0;
  private readonly held: (() => void)[] = [];

  constructor(private readonly deps: OpeningDeps) {
    this.state = deps.allowed && fresh(deps.storage) ? 'ready' : 'over';
  }

  get running(): boolean {
    return this.state === 'running';
  }

  /** The player took the controls. */
  begin(): void {
    if (this.state !== 'ready') return;
    this.state = 'asked';
    this.deps.ask();
  }

  /** The server put us at the wheel. */
  started(to: { readonly x: number; readonly z: number } | undefined): void {
    this.state = 'running';
    try {
      this.deps.storage?.setItem(OPENING_KEY, '1');
    } catch {
      // Not remembered: it happens once more, nothing worse.
    }
    this.deps.aim(to);
  }

  /** What you carry now; nothing means it is banked, lost or taken. */
  carrying(cash: number): void {
    if (this.state === 'running' && cash === 0) {
      this.deps.aim(undefined);
      this.finish();
    }
  }

  /** Does it now, or when the opening is over. */
  after(show: () => void): void {
    if (this.state === 'over') show();
    else this.held.push(show);
  }

  update(dtSeconds: number): void {
    if (this.state !== 'asked') return;
    this.waited += dtSeconds;
    if (this.waited >= ANSWER_SECONDS) this.finish();
  }

  private finish(): void {
    this.state = 'over';
    for (const show of this.held.splice(0)) show();
  }
}

function fresh(storage: Store): boolean {
  try {
    return storage !== undefined && storage.getItem(OPENING_KEY) !== '1';
  } catch {
    return false;
  }
}
