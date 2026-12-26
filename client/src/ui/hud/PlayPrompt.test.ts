import { describe, expect, it } from 'vitest';
import { I18n } from '../../i18n/I18n';
import { PlayPrompt } from './PlayPrompt';

function setup() {
  const i18n = new I18n('en');
  const invite = document.createElement('a');
  const prompt = new PlayPrompt(document.createElement('div'), i18n, invite);
  const shown = () => [!prompt.root.hidden, !invite.hidden];
  return { i18n, prompt, shown };
}

describe('PlayPrompt', () => {
  it('shows while the mouse is free', () => {
    const { prompt, shown } = setup();
    expect(prompt.root.textContent).toBe('Click to play');
    expect(shown()).toEqual([true, true]);
    prompt.setLocked(true);
    expect(shown()).toEqual([false, false]);
    prompt.setLocked(false);
    expect(shown()).toEqual([true, true]);
  });

  it('makes room for a subtitle or a panel, and comes back after it', () => {
    const { prompt, shown } = setup();
    prompt.setCovered(true);
    expect(shown()).toEqual([false, false]);
    prompt.setCovered(false);
    expect(shown()).toEqual([true, true]);
  });

  it('keeps a notice on screen whatever happens, in the language of the moment', () => {
    const { i18n, prompt, shown } = setup();
    prompt.setNotice(() => i18n.t('connection.waiting'));
    prompt.setLocked(true);
    prompt.setCovered(true);
    expect(shown()).toEqual([true, false]);
    const english = prompt.root.textContent;
    i18n.setLocale('hi');
    expect(prompt.root.textContent).not.toBe(english);
  });
});
