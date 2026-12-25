import type { Action } from '@heist/shared';
import type { I18n } from '../../i18n/I18n';
import type { MessageKey } from '../../i18n/en';
import { clear, h } from '../dom';
import './phone.css';

/** An app on the phone: it does what an action's key would do. */
export interface PhoneApp {
  readonly action: Action;
  readonly glyph: string;
  readonly label: MessageKey;
  /** The tile's colour (any CSS colour). */
  readonly tint: string;
}

/** Apps as they lie on the screen, the ones a heist needs first. */
export const PHONE_APPS: readonly PhoneApp[] = [
  { action: 'tasks', glyph: '❯_', label: 'phone.hack', tint: '#2f9e6b' },
  { action: 'map', glyph: '⌖', label: 'phone.map', tint: '#3a78c2' },
  { action: 'contracts', glyph: '✔', label: 'phone.jobs', tint: '#c8862a' },
  { action: 'squad', glyph: '☏', label: 'phone.contacts', tint: '#5a9f3c' },
  { action: 'shop', glyph: '$', label: 'phone.shop', tint: '#b5473c' },
  { action: 'story', glyph: '✉', label: 'phone.messages', tint: '#3f8f9e' },
  { action: 'skills', glyph: '✦', label: 'phone.skills', tint: '#7a5bc0' },
  { action: 'wardrobe', glyph: '♟', label: 'phone.clothes', tint: '#a64d84' },
  { action: 'profile', glyph: '☺', label: 'phone.profile', tint: '#5d6b7d' },
  { action: 'citydb', glyph: '≣', label: 'phone.citydb', tint: '#2c6f86' },
  { action: 'leaderboard', glyph: '★', label: 'phone.records', tint: '#b08a1e' },
  { action: 'league', glyph: '⚑', label: 'phone.league', tint: '#8a4b2c' },
  { action: 'collection', glyph: '◈', label: 'phone.chips', tint: '#4c5fb0' },
  { action: 'review', glyph: '↺', label: 'phone.review', tint: '#6b6b6b' },
  { action: 'photo', glyph: '◉', label: 'phone.camera', tint: '#39424e' },
  { action: 'settings', glyph: '⚙', label: 'phone.settings', tint: '#4a4f57' },
];

const COLUMNS = 3;
const STEPS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -COLUMNS,
  ArrowDown: COLUMNS,
};

/**
 * The phone (Phase 45.1): every screen of the game behind one key, in the corner of the view so
 * the street stays visible. The arrows and Enter work it while the other hand walks; it can be
 * clicked or touched as well.
 * Pattern: Command — Why: an app is only the name of an action, so the phone, a key, a pad button
 * and a touch all end in the same handler, and a new app is one more line in PHONE_APPS.
 */
export class PhoneView {
  readonly root = h('aside', {
    class: 'phone',
    attrs: { 'data-role': 'phone', role: 'dialog', hidden: '' },
  });
  private readonly clock = h('span', { class: 'phone-clock' });
  private readonly grid = h('div', { class: 'phone-apps', attrs: { role: 'menu' } });
  private readonly name = h('div', { class: 'phone-name', attrs: { 'aria-live': 'polite' } });
  private tiles: HTMLElement[] = [];
  private at = 0;

  constructor(
    private readonly i18n: I18n,
    private readonly launch: (action: Action) => void,
    private readonly onToggle: (open: boolean) => void = () => {},
    private readonly time: () => Date = () => new Date(),
  ) {
    this.root.append(
      h('div', { class: 'phone-top' }, this.clock, h('span', { text: '▮▮▮' })),
      this.grid,
      this.name,
    );
    i18n.onChange(() => this.draw());
    this.draw();
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  toggle(): void {
    this.setOpen(!this.isOpen);
  }

  setOpen(open: boolean): void {
    if (open === this.isOpen) return;
    this.root.hidden = !open;
    if (open) {
      this.clock.textContent = this.time().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      this.select(this.at);
    }
    this.onToggle(open);
  }

  /** A key while the phone is out; true when it was the phone's. */
  key(code: string): boolean {
    if (!this.isOpen) return false;
    const step = STEPS[code];
    if (step !== undefined) {
      const to = this.at + step;
      if (to >= 0 && to < this.tiles.length) this.select(to);
      return true;
    }
    if (code === 'Enter' || code === 'NumpadEnter') {
      this.run(this.at);
      return true;
    }
    if (code === 'Backspace') {
      this.setOpen(false);
      return true;
    }
    return false;
  }

  private run(index: number): void {
    const app = PHONE_APPS[index];
    if (!app) return;
    this.at = index;
    this.setOpen(false);
    this.launch(app.action);
  }

  private select(index: number): void {
    this.at = index;
    this.tiles.forEach((tile, i) => tile.classList.toggle('phone-at', i === index));
    const app = PHONE_APPS[index];
    this.name.textContent = app ? this.i18n.t(app.label) : '';
  }

  private draw(): void {
    this.root.setAttribute('aria-label', this.i18n.t('phone.title'));
    clear(this.grid);
    this.tiles = PHONE_APPS.map((app, i) =>
      h(
        'button',
        {
          class: 'phone-app',
          attrs: { role: 'menuitem', 'data-app': app.action, style: `--tint:${app.tint}` },
          on: { click: () => this.run(i), pointerenter: () => this.select(i) },
        },
        h('i', { text: app.glyph, attrs: { 'aria-hidden': 'true' } }),
        h('span', { text: this.i18n.t(app.label) }),
      ),
    );
    this.grid.append(...this.tiles);
    this.select(this.at);
  }
}
