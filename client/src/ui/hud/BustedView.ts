import type { I18n } from '../../i18n/I18n';
import { h } from '../dom';

const SHOW_MS = 3200;

/**
 * Arrested (51.5): the street greys and one large word fills the screen, as on going down, before
 * the card that says what the police took.
 */
export class BustedView {
  readonly root: HTMLElement;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    i18n: I18n,
    private readonly body: HTMLElement = document.body,
  ) {
    this.root = h(
      'div',
      { class: 'hud-dead hud-busted', attrs: { role: 'alert' } },
      h('h1', { text: i18n.t('hud.busted') }),
    );
    this.root.hidden = true;
  }

  show(): void {
    this.root.hidden = false;
    this.body.classList.add('is-busted');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.root.hidden = true;
      this.body.classList.remove('is-busted');
    }, SHOW_MS);
  }

  destroy(): void {
    clearTimeout(this.timer);
    this.body.classList.remove('is-busted');
    this.root.remove();
  }
}
