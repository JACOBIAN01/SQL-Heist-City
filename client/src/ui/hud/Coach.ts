import { keyLabel, type Action } from '@heist/shared';
import type { I18n } from '../../i18n/I18n';
import type { MessageKey } from '../../i18n/en';
import { clear, h } from '../dom';

/** What is going on, as far as a tip cares. */
export interface Situation {
  readonly alive: boolean;
  readonly moved: boolean;
  readonly driving: boolean;
  readonly armed: boolean;
  readonly hurt: boolean;
  readonly wanted: boolean;
  readonly carrying: boolean;
  /** Seconds since you could first act. */
  readonly played: number;
}

interface Tip {
  readonly id: string;
  readonly text: MessageKey;
  /** Keys to press, shown as caps before the text. */
  readonly keys: readonly Action[];
  readonly when: (s: Situation) => boolean;
  /** Doing any of these means the player knows. */
  readonly learnt: readonly Action[];
}

/** In order of need: the first that applies is the one shown. */
const TIPS: readonly Tip[] = [
  {
    id: 'move',
    text: 'tip.move',
    keys: ['forward', 'left', 'back', 'right', 'sprint'],
    when: (s) => !s.moved && !s.driving,
    learnt: [],
  },
  {
    id: 'hurt',
    text: 'tip.heal',
    keys: ['tasks'],
    when: (s) => s.hurt,
    learnt: ['tasks'],
  },
  { id: 'wanted', text: 'tip.wanted', keys: [], when: (s) => s.wanted, learnt: [] },
  {
    id: 'drive',
    text: 'tip.drive',
    keys: ['jump', 'radio', 'use'],
    when: (s) => s.driving,
    learnt: [],
  },
  { id: 'cash', text: 'tip.cash', keys: ['map'], when: (s) => s.carrying, learnt: ['map'] },
  {
    id: 'gun',
    text: 'tip.gun',
    keys: ['aim', 'reload', 'cover'],
    when: (s) => s.armed && !s.driving,
    learnt: ['cover'],
  },
  {
    id: 'phone',
    text: 'tip.phone',
    keys: ['phone'],
    when: (s) => s.played > 25 && s.moved,
    learnt: ['phone'],
  },
];
/** A tip stays this long (s), then leaves the screen alone for a while, and comes this often in all. */
const STAYS = 7;
const PAUSE = 6;
const TIMES = 2;
const KEY = 'heist:tips';

type Store = Pick<Storage, 'getItem' | 'setItem'> | undefined;

/**
 * Key hints that come when they help (45.4): one short line at a time, only in the situation it is
 * about, and never again once you have done it or seen it twice. Remembered in this browser.
 */
export class Coach {
  readonly root = h('div', {
    class: 'coach',
    attrs: { 'data-role': 'coach', role: 'status', hidden: '' },
  });
  private readonly seen: Record<string, number>;
  private current: Tip | undefined;
  private left = 0;
  private pause = 1;

  constructor(
    private readonly i18n: I18n,
    private readonly keys: (action: Action) => readonly string[],
    private readonly storage: Store,
  ) {
    this.seen = read(storage);
  }

  /** The player did something: whoever does it needs no tip about it. */
  did(action: Action): void {
    for (const tip of TIPS) if (tip.learnt.includes(action)) this.retire(tip);
  }

  update(s: Situation, dtSeconds: number): void {
    if (this.current) {
      this.left -= dtSeconds;
      if (this.left <= 0 || !s.alive || !this.current.when(s)) this.hide();
      return;
    }
    this.pause -= dtSeconds;
    if (this.pause > 0 || !s.alive) return;
    const tip = TIPS.find((t) => (this.seen[t.id] ?? 0) < TIMES && t.when(s));
    if (tip) this.show(tip);
  }

  private show(tip: Tip): void {
    this.current = tip;
    this.left = STAYS;
    this.count(tip, (this.seen[tip.id] ?? 0) + 1);
    clear(this.root);
    const caps = tip.keys
      .map((a) => this.keys(a)[0])
      .filter((k) => k !== undefined)
      .map((k) => h('kbd', { text: keyLabel(k) }));
    this.root.append(...caps, h('span', { text: this.i18n.t(tip.text) }));
    this.root.hidden = false;
  }

  private hide(): void {
    this.current = undefined;
    this.pause = PAUSE;
    this.root.hidden = true;
  }

  private retire(tip: Tip): void {
    if ((this.seen[tip.id] ?? 0) < TIMES) this.count(tip, TIMES);
    if (this.current === tip) this.hide();
  }

  private count(tip: Tip, times: number): void {
    this.seen[tip.id] = times;
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.seen));
    } catch {
      // Not remembered: the tip comes once more next time.
    }
  }
}

function read(storage: Store): Record<string, number> {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(KEY) ?? '{}');
    if (typeof raw !== 'object' || raw === null) return {};
    return Object.fromEntries(
      Object.entries(raw).filter((e): e is [string, number] => typeof e[1] === 'number'),
    );
  } catch {
    return {};
  }
}
