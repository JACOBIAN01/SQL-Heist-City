import { h } from '../dom';

const SHOW_MS = 4500;

/**
 * Where you are, lower right, as GTA writes it (Phase 51.1): the district in large type, the
 * street under it. Getting into a car shows the car's name in the same place (51.2).
 */
export class PlaceCard {
  readonly root: HTMLElement;
  private readonly title = h('strong');
  private readonly sub = h('span');
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.root = h(
      'div',
      { class: 'place-card', attrs: { 'aria-live': 'polite' } },
      this.title,
      this.sub,
    );
    this.root.hidden = true;
  }

  show(title: string, sub = ''): void {
    this.title.textContent = title;
    this.sub.textContent = sub;
    this.sub.hidden = sub === '';
    this.root.hidden = false;
    // Starts the entrance again when a new name replaces one still on screen.
    this.root.classList.remove('in');
    void this.root.offsetWidth;
    this.root.classList.add('in');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.root.hidden = true), SHOW_MS);
  }

  destroy(): void {
    clearTimeout(this.timer);
    this.root.remove();
  }
}

/**
 * When to name the place (51.1): once a new district has held for a moment, or a new street
 * when the last card was a while ago, so a crossing or a kerb never makes the card flicker.
 */
export class PlaceWatch {
  private pending = '';
  private heldFor = 0;
  private sinceShown = Infinity;
  private shownDistrict = '';
  private shownStreet = '';

  constructor(
    private readonly holdSec = 0.8,
    private readonly streetGapSec = 10,
  ) {}

  /** Call each frame; returns the place to name now, if any. */
  update(
    place: { readonly district: string; readonly street: string } | undefined,
    dtSec: number,
  ): { readonly district: string; readonly street: string } | undefined {
    this.sinceShown += dtSec;
    const key = place ? `${place.district}|${place.street}` : '';
    if (key !== this.pending) {
      this.pending = key;
      this.heldFor = dtSec;
    } else this.heldFor += dtSec;
    if (!place || this.heldFor < this.holdSec) return undefined;
    const newDistrict = place.district !== this.shownDistrict;
    const newStreet = place.street !== this.shownStreet && this.sinceShown >= this.streetGapSec;
    if (!newDistrict && !newStreet) return undefined;
    this.shownDistrict = place.district;
    this.shownStreet = place.street;
    this.sinceShown = 0;
    return place;
  }
}
