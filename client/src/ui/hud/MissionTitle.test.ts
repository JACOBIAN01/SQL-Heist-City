import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobMessage, StoryMessage } from '@heist/shared';
import { I18n } from '../../i18n/I18n';
import { MissionTitle, MissionWatch } from './MissionTitle';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const job = (status: JobMessage['status'], kind: JobMessage['kind'] = 'race'): JobMessage => ({
  t: 'job',
  kind,
  status,
  targets: [],
  index: 0,
  secondsLeft: 60,
  reward: 100,
});

const story = (step: number, title: string): StoryMessage =>
  ({
    t: 'story',
    chains: [
      {
        bank: 'b1',
        name: 'The Reserve Job',
        fixer: { name: 'Mara', role: 'fixer' },
        state: 'active',
        step,
        total: 3,
        current: { title, text: '' },
      },
    ],
    pages: 0,
  }) as StoryMessage;

describe('MissionWatch (51.4)', () => {
  it('titles a side job when it starts, once', () => {
    const watch = new MissionWatch(new I18n('en'));
    expect(watch.onJob(job('none'))).toBeUndefined();
    expect(watch.onJob(job('active'))).toEqual({ title: 'Street Race', sub: 'Side job' });
    expect(watch.onJob(job('active'))).toBeUndefined();
    watch.onJob(job('done'));
    expect(watch.onJob(job('active', 'delivery'))?.title).toBe('The Drop');
  });

  it('titles the next story step, but not the one you join on', () => {
    const watch = new MissionWatch(new I18n('en'));
    expect(watch.onStory(story(1, 'Case the lobby'))).toBeUndefined();
    expect(watch.onStory(story(1, 'Case the lobby'))).toBeUndefined();
    expect(watch.onStory(story(2, 'Find the inside man'))).toEqual({
      title: 'Find the inside man',
      sub: 'The Reserve Job',
    });
  });

  it('shows a title in large type and lets it go', () => {
    const title = new MissionTitle();
    title.show('Street Race', 'Side job');
    expect(title.root.hidden).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(title.root.hidden).toBe(true);
  });
});
