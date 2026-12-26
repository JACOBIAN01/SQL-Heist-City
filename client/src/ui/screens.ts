import type { Action } from '@heist/shared';

/** Something that can be shown or put away: a panel, a view, a plain element. */
export interface Screen {
  hidden: HTMLElement['hidden'];
}

/**
 * The full-size screens of a match, each behind one action. Opening one puts the others away, so
 * there is never a stack of windows over the street.
 */
export class Screens {
  private readonly byAction = new Map<
    Action,
    { screen: Screen; mouse: boolean; shown?: () => void }
  >();
  private readonly others: Screen[] = [];

  constructor(private readonly freeMouse: () => void) {}

  /** `mouse` is false for screens that are only read; `shown` runs each time one opens. */
  add(action: Action, screen: Screen, options: { mouse?: boolean; shown?: () => void } = {}): this {
    const { mouse = true, shown } = options;
    this.byAction.set(action, { screen, mouse, ...(shown ? { shown } : {}) });
    return this;
  }

  /** Screens the game opens itself (a shop counter, the payout): closed with the rest. */
  also(...screens: Screen[]): this {
    this.others.push(...screens);
    return this;
  }

  get actions(): Iterable<Action> {
    return this.byAction.keys();
  }

  toggle(action: Action): void {
    const entry = this.byAction.get(action);
    if (!entry) return;
    const open = entry.screen.hidden;
    for (const other of this.byAction.values()) if (other !== entry) other.screen.hidden = true;
    entry.screen.hidden = !open;
    if (!open) return;
    if (entry.mouse) this.freeMouse();
    entry.shown?.();
  }

  /** Whether one of them is up. */
  get open(): boolean {
    for (const { screen } of this.byAction.values()) if (!screen.hidden) return true;
    return this.others.some((screen) => !screen.hidden);
  }

  closeAll(): void {
    for (const { screen } of this.byAction.values()) screen.hidden = true;
    for (const screen of this.others) screen.hidden = true;
  }
}
