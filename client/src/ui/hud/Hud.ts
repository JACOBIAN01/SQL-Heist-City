import { theme } from '../../theme/theme';
import { h } from '../dom';
import { WeaponBar } from './WeaponBar';
import './hud.css';

/** What game logic may ask of the HUD. Kept as an interface so logic is tested without a DOM. */
export interface HudView {
  setHealth(hp: number, max: number): void;
  setProtected(isProtected: boolean): void;
  flashDamage(): void;
  showHitMarker(head: boolean): void;
  addKill(killer: string, victim: string, involvesYou: boolean): void;
  /** A heist event in the same feed (alarm, vault open, banked, bounty), coloured by tone. */
  addEvent(text: string, tone: FeedTone): void;
  setDead(dead: boolean, secondsLeft?: number): void;
  /** A progress bar with a label (banking…); undefined hides it. */
  setProgress(progress: { label: string; fraction: number } | undefined): void;
  /** The guns owned and the one in hand. */
  setArms(owned: readonly string[], current: string): void;
  /** Rounds in the magazine, rounds in reserve, and whether the magazine is being changed. */
  setAmmo(rounds: number, spare?: number, reloading?: boolean): void;
  /** Cash on you and cash that is safe. */
  setPurse(carried: number, banked: number): void;
  /** What the use key does here (undefined: nothing in reach). */
  setPrompt(text: string | undefined): void;
  /** A short message in the middle of the screen. */
  toast(text: string): void;
}

export type FeedTone = 'alarm' | 'vault' | 'bounty' | 'good';

/** $1,234 */
export const formatMoney = (amount: number): string => theme.money(amount);

const MAX_FEED = 5;
const FEED_MS = 5000;
const EVENT_MS = 8000;
const TICK_MS = 2600;

/** Plain-DOM HUD (no framework: bundle budget). Text always goes in as text nodes, never HTML. */
export class Hud implements HudView {
  readonly root: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly hpText: HTMLElement;
  private readonly shield: HTMLElement;
  private readonly marker: HTMLElement;
  private readonly flash: HTMLElement;
  private readonly feed: HTMLElement;
  private readonly dead: HTMLElement;
  private readonly deadSub: HTMLElement;
  private readonly carriedText: HTMLElement;
  private readonly carriedLine: HTMLElement;
  private readonly bankedText: HTMLElement;
  private readonly ticker: HTMLElement;
  private lastTotal: number | undefined;
  private readonly weapons = new WeaponBar();
  private readonly progressBox: HTMLElement;
  private readonly progressFill: HTMLElement;
  private readonly progressLabel: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly toastBox: HTMLElement;
  private readonly scope: HTMLElement;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private markerTimer: ReturnType<typeof setTimeout> | undefined;
  private flashTimer: ReturnType<typeof setTimeout> | undefined;

  /** `useKey` is what the player's "use" key is called now. */
  /** `wasted` is the one word on the screen when you go down, in the player's language. */
  constructor(
    host: HTMLElement,
    private readonly useKey: () => string = () => 'F',
    wasted = 'Wasted',
  ) {
    this.fill = h('div', { class: 'hud-health-fill' });
    this.hpText = h('span');
    this.shield = h('div', { class: 'hud-shield', text: 'Spawn protection' });
    this.shield.hidden = true;
    this.marker = h('div', { class: 'hud-hitmarker' });
    this.flash = h('div', { class: 'hud-flash' });
    this.feed = h('div', { class: 'hud-feed', attrs: { 'aria-live': 'polite' } });
    this.deadSub = h('div');
    this.dead = h('div', { class: 'hud-dead' }, h('h1', { text: wasted }), this.deadSub);
    this.dead.hidden = true;
    this.carriedText = h('b', { text: '$0' });
    this.bankedText = h('b', { text: '$0' });
    this.carriedLine = h('div', { class: 'hud-purse-carried' }, 'ON YOU ', this.carriedText);
    this.carriedLine.hidden = true;
    this.ticker = h('div', { class: 'hud-purse-ticks', attrs: { 'aria-hidden': 'true' } });
    this.progressFill = h('div', { class: 'hud-progress-fill' });
    this.progressLabel = h('div');
    this.progressBox = h(
      'div',
      { class: 'hud-progress' },
      this.progressLabel,
      h('div', { class: 'hud-progress-bar' }, this.progressFill),
    );
    this.progressBox.hidden = true;
    this.prompt = h('div', { class: 'hud-prompt' });
    this.prompt.hidden = true;
    this.toastBox = h('div', { class: 'hud-toast', attrs: { 'aria-live': 'polite' } });
    this.toastBox.hidden = true;
    this.scope = h('div', { class: 'hud-scope', attrs: { 'aria-hidden': 'true' } });
    this.scope.hidden = true;

    this.root = h(
      'div',
      { class: 'hud' },
      this.scope,
      this.flash,
      h('div', { class: 'hud-crosshair' }),
      this.marker,
      this.feed,
      h(
        'div',
        { class: 'hud-purse' },
        h('div', { class: 'hud-purse-banked' }, h('span', { text: 'BANKED' }), this.bankedText),
        this.carriedLine,
        this.ticker,
      ),
      this.weapons.root,
      this.progressBox,
      this.prompt,
      this.toastBox,
      h(
        'div',
        { class: 'hud-health' },
        h('div', { class: 'hud-health-label' }, h('span', { text: 'HEALTH' }), this.hpText),
        h('div', { class: 'hud-health-bar' }, this.fill),
        this.shield,
      ),
      this.dead,
    );
    host.append(this.root);
  }

  setHealth(hp: number, max: number): void {
    const fraction = Math.max(0, Math.min(1, hp / max));
    this.fill.style.width = `${fraction * 100}%`;
    this.fill.dataset.low = String(fraction <= 0.3);
    this.hpText.textContent = String(Math.max(0, Math.round(hp)));
  }

  /** A sniper scope over the view while zoomed far in. */
  setScoped(scoped: boolean): void {
    this.scope.hidden = !scoped;
  }

  setProtected(isProtected: boolean): void {
    this.shield.hidden = !isProtected;
  }

  flashDamage(): void {
    this.flash.classList.add('show');
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => this.flash.classList.remove('show'), 60);
  }

  showHitMarker(head: boolean): void {
    this.marker.dataset.head = String(head);
    this.marker.classList.add('show');
    clearTimeout(this.markerTimer);
    this.markerTimer = setTimeout(() => this.marker.classList.remove('show'), 150);
  }

  addKill(killer: string, victim: string, involvesYou: boolean): void {
    const item = h(
      'div',
      { class: 'hud-feed-item' },
      involvesYou ? h('b', { text: killer }) : killer,
      ' ✖ ',
      involvesYou ? h('b', { text: victim }) : victim,
    );
    this.pushFeed(item, FEED_MS);
  }

  addEvent(text: string, tone: FeedTone): void {
    const item = h('div', { class: 'hud-feed-item', text, attrs: { 'data-tone': tone } });
    // Heist news stays up longer than a kill: it is where to go next.
    this.pushFeed(item, EVENT_MS);
  }

  private pushFeed(item: HTMLElement, ms: number): void {
    this.feed.append(item);
    while (this.feed.children.length > MAX_FEED) this.feed.firstElementChild?.remove();
    setTimeout(() => item.remove(), ms);
  }

  setDead(dead: boolean, secondsLeft?: number): void {
    this.dead.hidden = !dead;
    this.deadSub.textContent =
      dead && secondsLeft !== undefined
        ? `Respawning in ${Math.max(0, Math.ceil(secondsLeft))}…`
        : '';
  }

  setProgress(progress: { label: string; fraction: number } | undefined): void {
    this.progressBox.hidden = progress === undefined;
    if (!progress) return;
    this.progressLabel.textContent = progress.label;
    this.progressFill.style.width = `${Math.max(0, Math.min(1, progress.fraction)) * 100}%`;
  }

  setArms(owned: readonly string[], current: string): void {
    this.weapons.setArms(owned, current);
  }

  setAmmo(rounds: number, spare = 0, reloading = false): void {
    this.weapons.setAmmo(rounds, spare, reloading);
  }

  /**
   * Banked cash is the one large green figure; cash on you, which can still be lost, sits under it
   * while you have any. Money gained or lost ticks under both as +$ or −$, as in GTA (51.3);
   * banking moves cash from one to the other, so it does not tick.
   */
  setPurse(carried: number, banked: number): void {
    this.carriedText.textContent = formatMoney(carried);
    this.bankedText.textContent = formatMoney(banked);
    this.carriedLine.hidden = carried <= 0;
    const total = carried + banked;
    const delta = this.lastTotal === undefined ? 0 : total - this.lastTotal;
    this.lastTotal = total;
    if (delta === 0) return;
    const tick = h('div', {
      class: `hud-purse-tick ${delta > 0 ? 'up' : 'down'}`,
      text: `${delta > 0 ? '+' : '−'}${formatMoney(Math.abs(delta))}`,
    });
    this.ticker.prepend(tick);
    while (this.ticker.children.length > 3) this.ticker.lastElementChild?.remove();
    setTimeout(() => tick.remove(), TICK_MS);
  }

  setPrompt(text: string | undefined): void {
    this.prompt.hidden = text === undefined;
    this.prompt.replaceChildren(
      ...(text === undefined ? [] : [h('kbd', { text: this.useKey() }), h('span', { text })]),
    );
  }

  toast(text: string): void {
    text = theme.text(text);
    this.toastBox.textContent = text;
    this.toastBox.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toastBox.hidden = true), 2000);
  }

  destroy(): void {
    clearTimeout(this.toastTimer);
    clearTimeout(this.markerTimer);
    clearTimeout(this.flashTimer);
    this.root.remove();
  }
}
