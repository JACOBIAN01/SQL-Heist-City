import type { ArrestMessage } from '@heist/shared';
import type { I18n } from '../i18n/I18n';
import { h } from '../ui/dom';

/** A bar that fills while an officer has hold of you (44.4): move before it is full. */
export class ArrestView {
  private readonly fill = h('span', { class: 'arrest-fill' });
  readonly root: HTMLElement;

  constructor(i18n: I18n) {
    this.root = h(
      'div',
      { class: 'arrest', attrs: { role: 'alert', hidden: '' } },
      h('strong', { text: i18n.t('arrest.holding') }),
      h('span', { class: 'arrest-bar' }, this.fill),
    );
  }

  update(message: ArrestMessage): void {
    const holding = message.state === 'holding';
    this.root.hidden = !holding;
    if (!holding) return;
    this.fill.style.animation = 'none';
    void this.fill.offsetWidth; // starts the animation over
    this.fill.style.animation = `arrest-fill ${message.seconds ?? 2}s linear forwards`;
  }
}
