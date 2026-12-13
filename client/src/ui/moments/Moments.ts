import type { JsonServerMessage } from '@heist/shared';
import type { I18n } from '../../i18n/I18n';
import { MomentCard } from './MomentCard';

/** Losing the police is worth a card from this many stars. */
const WORTH_LOSING = 2;

/**
 * Reads what the server says and picks the few moments worth a big card: the opening, a vault you
 * opened up, a heist brought home, the police lost, an arrest, a crew driven home.
 * Pattern: Facade — Why: the message loop hands over every message once and need not know which of
 * them make a moment, or that some only do after another.
 */
export class Moments {
  readonly card = new MomentCard();
  private stars = 0;
  /** The stars went with a death or an arrest, not by getting away. */
  private taken = false;

  constructor(
    private readonly i18n: I18n,
    private readonly money: (amount: number) => string,
  ) {}

  /** You died: what follows from it is not a moment of its own. */
  died(): void {
    this.taken = true;
  }

  handle(m: JsonServerMessage): void {
    const { t } = this.i18n;
    switch (m.t) {
      case 'opening':
        this.card.show({
          kind: 'start',
          title: t('moment.start'),
          line: t('moment.startLine', { cash: this.money(m.cash) }),
        });
        break;
      case 'acts':
        if (m.act === 'getaway' && m.take > 0 && !this.away)
          this.card.show({
            kind: 'vault',
            title: t('moment.vault'),
            line: t('moment.vaultLine', { cash: this.money(m.take) }),
          });
        this.away = m.act === 'getaway';
        break;
      case 'payout':
        if (m.outcome === 'complete')
          this.card.show({
            kind: 'score',
            title: t('moment.score'),
            line: t('moment.scoreLine', { cash: this.money(m.total) }),
          });
        break;
      case 'police':
        if (m.stars === 0 && this.stars >= WORTH_LOSING && !this.taken)
          this.card.show({ kind: 'lost', title: t('moment.lost') });
        this.stars = m.stars;
        if (m.stars > 0) this.taken = false;
        break;
      case 'arrest':
        if (m.state !== 'arrested') break;
        this.taken = true;
        this.card.show({
          kind: 'caught',
          title: t('moment.caught'),
          line: t('arrest.done', { lost: (m.lost ?? 0).toLocaleString('en-US') }),
        });
        break;
      case 'crew_cut':
        this.card.show({
          kind: 'driver',
          title: t('moment.driver'),
          line: t('moment.driverLine', { cash: this.money(m.amount), name: m.from }),
        });
        break;
      case 'stunt': {
        const all = m.cash > 0 && m.done === m.of;
        this.card.show({
          kind: 'stunt',
          title: t(all ? 'moment.stuntAll' : 'moment.stunt', { metres: m.metres }),
          line:
            m.cash > 0
              ? t('moment.stuntLine', { cash: this.money(m.cash), done: m.done, of: m.of })
              : t('moment.stuntAgain'),
        });
        break;
      }
      default:
    }
  }

  private away = false;
}
