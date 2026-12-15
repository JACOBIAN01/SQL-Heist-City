import type { JobMessage, StoryMessage } from '@heist/shared';
import type { I18n } from '../../i18n/I18n';
import { h } from '../dom';

const SHOW_MS = 4200;

/** A job's or a story step's title in large type as it starts, as GTA opens a mission (51.4). */
export class MissionTitle {
  readonly root: HTMLElement;
  private readonly title = h('strong');
  private readonly sub = h('span');
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.root = h(
      'div',
      { class: 'mission-title', attrs: { role: 'status' } },
      this.title,
      this.sub,
    );
    this.root.hidden = true;
  }

  show(title: string, sub = ''): void {
    this.title.textContent = title;
    this.sub.textContent = sub;
    this.root.hidden = false;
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

/** Decides which messages open a mission: a job going active, or the story's next step. */
export class MissionWatch {
  private job = '';
  private step: string | undefined;

  constructor(private readonly i18n: I18n) {}

  /** A side job that has just started, as a title and a line. */
  onJob(m: JobMessage): { title: string; sub: string } | undefined {
    const key = m.status === 'active' ? m.kind : '';
    const started = key !== '' && key !== this.job;
    this.job = key;
    return started
      ? { title: this.i18n.t(`mission.${m.kind}`), sub: this.i18n.t('mission.sideJob') }
      : undefined;
  }

  /** The story's active step when it changes; the first message (on joining) only sets where you are. */
  onStory(m: StoryMessage): { title: string; sub: string } | undefined {
    const chain = m.chains.find((c) => c.state === 'active');
    const step = chain?.current ? `${chain.name}|${chain.step}` : '';
    const first = this.step === undefined;
    const changed = step !== this.step;
    this.step = step;
    if (first || !changed || !chain?.current) return undefined;
    return { title: chain.current.title, sub: chain.name };
  }
}
