// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { I18n } from '../../i18n/I18n';
import { LoadingView } from './LoadingView';

describe('LoadingView', () => {
  it('fills the bar for files, then for what cannot be drawn yet, and never goes back', () => {
    const view = new LoadingView(new I18n('en'));
    const bar = view.root.querySelector('progress') as HTMLProgressElement;
    view.files(1, 2);
    expect(bar.value).toBeCloseTo(0.3);
    view.files(1, 10);
    expect(bar.value).toBeCloseTo(0.3);
    view.files(10, 10);
    view.preparing(40);
    expect(bar.value).toBeCloseTo(0.6);
    view.preparing(10);
    expect(bar.value).toBeCloseTo(0.9);
    view.preparing(0);
    expect(bar.value).toBe(1);
  });

  it('says what is going on, also to a screen reader, and leaves when done', () => {
    const view = new LoadingView(new I18n('en'));
    document.body.append(view.root);
    expect(view.root.getAttribute('role')).toBe('status');
    expect(view.root.textContent).toMatch(/city/i);
    view.done();
    expect(document.querySelector('.loading-view')).toBeNull();
  });
});
