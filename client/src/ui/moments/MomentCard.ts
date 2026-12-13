import { clear, h } from '../dom';
import { EMBLEMS, type MomentKind } from './emblems';
import './moments.css';

export interface Moment {
  readonly kind: MomentKind;
  readonly title: string;
  readonly line?: string;
}

/** How long a card stays (s), and the least a waiting one gives the card before it. */
const STAYS = 3.6;
const LEAST = 1.6;

/**
 * The big card for the few moments that matter (Phase 46.2): across the middle of the view, gone by
 * itself, never in the way of the mouse. One at a time; a new one waits its short turn.
 */
export class MomentCard {
  readonly root = h('div', {
    class: 'moment',
    attrs: { 'data-role': 'moment', role: 'status', hidden: '' },
  });
  private readonly waiting: Moment[] = [];
  private shown = 0;

  show(moment: Moment): void {
    if (this.root.hidden) this.draw(moment);
    else this.waiting.push(moment);
  }

  update(dtSeconds: number): void {
    if (this.root.hidden) return;
    this.shown += dtSeconds;
    if (this.shown < (this.waiting.length > 0 ? LEAST : STAYS)) return;
    const next = this.waiting.shift();
    if (next) this.draw(next);
    else this.root.hidden = true;
  }

  private draw(moment: Moment): void {
    this.shown = 0;
    clear(this.root);
    this.root.dataset.kind = moment.kind;
    const art = h('div', { class: 'moment-art', attrs: { 'aria-hidden': 'true' } });
    art.innerHTML = EMBLEMS[moment.kind]; // our own drawings, below: nothing from a player gets here
    this.root.append(
      art,
      h(
        'div',
        { class: 'moment-words' },
        h('strong', { text: moment.title }),
        ...(moment.line ? [h('span', { text: moment.line })] : []),
      ),
    );
    this.root.hidden = false;
    // The same card twice in a row slides in again.
    this.root.style.animation = 'none';
    void this.root.offsetWidth;
    this.root.style.animation = '';
  }
}
