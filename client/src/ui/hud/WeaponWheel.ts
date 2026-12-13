import { WEAPON_IDS } from '@heist/shared';
import { h } from '../dom';
import { rewardIcon } from '../icons/icons';
import { rewardLabel } from '../sql/labels';

/** Movement (px of mouse) that counts as pointing somewhere, and the furthest it adds up to. */
const DEAD = 18;
const REACH = 90;
/** Distance (px) of a slot from the middle. */
const RADIUS = 150;

const SLOTS = ['', ...WEAPON_IDS] as const;

/**
 * Every gun behind one key (42.3): hold it, point, let go. Guns you have not earned are there too,
 * dimmed, so the wheel also says what there is to solve for.
 */
export class WeaponWheel {
  readonly root: HTMLElement;
  private readonly slots: HTMLButtonElement[];
  private readonly name: HTMLElement;
  private readonly note: HTMLElement;
  private owned: readonly string[] = [];
  private x = 0;
  private y = 0;
  private picked = 0;

  constructor(
    parent: HTMLElement,
    private readonly choose: (weapon: string) => void,
  ) {
    this.name = h('b', { class: 'wheel-name' });
    this.note = h('span', { class: 'wheel-note' });
    this.slots = SLOTS.map((id, i) => {
      const a = (i / SLOTS.length) * Math.PI * 2;
      const slot = h('button', {
        class: 'wheel-slot',
        attrs: { type: 'button', 'aria-label': label(id) },
      });
      slot.style.transform = `translate(${Math.round(Math.sin(a) * RADIUS)}px, ${Math.round(-Math.cos(a) * RADIUS)}px)`;
      if (id) slot.appendChild(rewardIcon(`gun:${id}`));
      else slot.appendChild(h('span', { class: 'wheel-fist', text: '✊' }));
      // A tap, on a touch screen: there is no pointing and letting go.
      slot.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.picked = i;
        this.close(true);
      });
      return slot;
    });
    this.root = h(
      'div',
      { class: 'weapon-wheel', attrs: { hidden: '', 'data-role': 'weapon-wheel' } },
      ...this.slots,
      h('div', { class: 'wheel-middle' }, this.name, this.note),
    );
    parent.appendChild(this.root);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(owned: readonly string[], current: string): void {
    this.owned = owned;
    this.x = this.y = 0;
    this.slots.forEach((slot, i) => {
      const id = SLOTS[i] as string;
      slot.dataset.owned = String(id === '' || owned.includes(id));
    });
    this.pick(Math.max(0, SLOTS.indexOf(current as (typeof SLOTS)[number])));
    this.root.hidden = false;
  }

  /** Points by mouse or stick movement (px, right and down positive). */
  point(dx: number, dy: number): void {
    this.x += dx;
    this.y += dy;
    const d = Math.hypot(this.x, this.y);
    if (d > REACH) {
      this.x *= REACH / d;
      this.y *= REACH / d;
    }
    if (d < DEAD) return;
    const turn = Math.atan2(this.x, -this.y) / (Math.PI * 2);
    this.pick((Math.round(turn * SLOTS.length) + SLOTS.length) % SLOTS.length);
  }

  /** Shuts the wheel; `take` holds what was pointed at. */
  close(take: boolean): void {
    if (!this.isOpen) return;
    this.root.hidden = true;
    const id = SLOTS[this.picked] as string;
    if (take && (id === '' || this.owned.includes(id))) this.choose(id);
  }

  private pick(index: number): void {
    this.picked = index;
    this.slots.forEach((slot, i) => slot.classList.toggle('picked', i === index));
    const id = SLOTS[index] as string;
    this.name.textContent = label(id);
    this.note.textContent =
      id === '' || this.owned.includes(id) ? '' : 'Solve a question to get it';
  }
}

const label = (id: string): string => (id ? rewardLabel(`gun:${id}`) : 'Fists');
