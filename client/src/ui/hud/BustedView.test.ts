import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18n } from '../../i18n/I18n';
import { BustedView } from './BustedView';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('BustedView (51.5)', () => {
  it('greys the street under one word, then gives it back', () => {
    const body = document.createElement('div');
    const view = new BustedView(new I18n('en'), body);
    view.show();
    expect(view.root.hidden).toBe(false);
    expect(view.root.textContent).toBe('Busted');
    expect(body.classList.contains('is-busted')).toBe(true);
    vi.advanceTimersByTime(4000);
    expect(view.root.hidden).toBe(true);
    expect(body.classList.contains('is-busted')).toBe(false);
  });
});
