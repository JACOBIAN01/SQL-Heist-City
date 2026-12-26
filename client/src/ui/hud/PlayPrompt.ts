import type { I18n } from '../../i18n/I18n';
import { h } from '../dom';
import './hud.css';

/**
 * "Click to play" and, for newcomers, the button to the tutorial: shown while the mouse is free
 * and nothing else is there to be read. A notice (the connection is gone) takes their place and
 * stays, whatever else is on the screen.
 */
export class PlayPrompt {
  readonly root = h('div', {
    class: 'click-to-play',
    attrs: { 'data-role': 'play-prompt', role: 'status' },
  });
  private locked = false;
  private covered = false;
  private notice: (() => string) | undefined;

  constructor(
    parent: HTMLElement,
    private readonly i18n: I18n,
    /** The button to the tutorial; none for those who have done it. */
    private readonly invite?: HTMLElement,
  ) {
    parent.append(this.root);
    i18n.onChange(() => this.draw());
    this.draw();
  }

  /** The game has the mouse. */
  setLocked(locked: boolean): void {
    if (locked === this.locked) return;
    this.locked = locked;
    this.draw();
  }

  /** A subtitle or a panel is showing where the prompt would be. */
  setCovered(covered: boolean): void {
    if (covered === this.covered) return;
    this.covered = covered;
    this.draw();
  }

  /** Says this instead, for good. A function, so that it follows the language. */
  setNotice(text: () => string): void {
    this.notice = text;
    this.draw();
  }

  private draw(): void {
    const away = this.locked || this.covered;
    this.root.textContent = this.notice?.() ?? this.i18n.t('game.hint');
    this.root.classList.toggle('notice', this.notice !== undefined);
    this.root.hidden = away && !this.notice;
    if (this.invite) this.invite.hidden = away || this.notice !== undefined;
  }
}
