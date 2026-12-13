import type { CrewMessage, SquadRole } from '@heist/shared';
import type { I18n } from '../../i18n/I18n';
import type { MessageKey } from '../../i18n/en';
import { h } from '../dom';
import './moments.css';

/** Your part in the squad's heist (Phase 46.3), in one line, and where the car should wait. */
export class CrewPlan {
  readonly root = h('div', {
    class: 'crew-plan',
    attrs: { 'data-role': 'crew', role: 'status', hidden: '' },
  });
  private last: CrewMessage | undefined;

  constructor(
    private readonly i18n: I18n,
    private readonly role: () => SquadRole | null,
  ) {
    i18n.onChange(() => this.draw());
  }

  /** The spot for the getaway car while there is a heist on. */
  get door(): { readonly x: number; readonly z: number } | undefined {
    return this.last && this.last.stage !== 'done' && this.last.stage !== 'away'
      ? this.last.at
      : undefined;
  }

  update(message: CrewMessage): void {
    this.last = message;
    this.draw();
  }

  private draw(): void {
    const m = this.last;
    this.root.hidden = !m || m.stage === 'done';
    if (!m || m.stage === 'done') return;
    const parts = [this.i18n.t(this.key(m))];
    if (m.stage !== 'away')
      parts.push(this.i18n.t(m.car ? 'crew.carReady' : m.missing ? 'crew.noDriver' : 'crew.noCar'));
    this.root.textContent = parts.join(' ');
  }

  private key(m: CrewMessage): MessageKey {
    if (m.stage === 'away') return 'crew.away';
    const role = this.role();
    if (role === 'driver')
      return m.stage === 'inside' ? 'crew.driver.inside' : 'crew.driver.pickup';
    if (m.stage === 'pickup') return 'crew.pickup';
    return role ? `crew.${role}` : 'crew.any';
  }
}
