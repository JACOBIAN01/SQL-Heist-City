import type { I18n } from '../../i18n/I18n';
import { h } from '../dom';
import './loading.css';

/** The first part of the bar is for the files, the rest for getting the city ready to be drawn. */
const FILES = 0.6;

/**
 * Covers the page until the city can be seen (Phase 54). Why: the match does not wait, so nobody
 * should be standing in it while their own screen is still dark or half empty.
 */
export class LoadingView {
  readonly root: HTMLElement;
  private readonly bar: HTMLProgressElement;
  private most = 0;

  constructor(i18n: Pick<I18n, 't'>) {
    this.bar = h('progress', {
      attrs: { max: '1', value: '0', 'aria-label': i18n.t('loading.city') },
    });
    this.root = h(
      'div',
      { class: 'loading-view', attrs: { role: 'status' } },
      h('p', { text: i18n.t('loading.city') }),
      this.bar,
    );
  }

  /** This many of the files asked for so far have arrived. */
  files(arrived: number, asked: number): void {
    if (asked > 0) this.reach((FILES * arrived) / asked);
  }

  /** This many things cannot be drawn yet. */
  preparing(left: number): void {
    this.most = Math.max(this.most, left);
    if (this.most > 0) this.reach(FILES + (1 - FILES) * (1 - left / this.most));
  }

  done(): void {
    this.root.remove();
  }

  /** Never back: more files are asked for along the way. */
  private reach(share: number): void {
    this.bar.value = Math.max(this.bar.value, Math.min(1, share));
  }
}
