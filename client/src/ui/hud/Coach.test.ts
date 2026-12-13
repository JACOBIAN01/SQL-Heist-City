import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS } from '@heist/shared';
import { I18n } from '../../i18n/I18n';
import { Coach, type Situation } from './Coach';

const idle: Situation = {
  alive: true,
  moved: false,
  driving: false,
  armed: false,
  hurt: false,
  wanted: false,
  carrying: false,
  played: 0,
};
const memory = () => {
  const all = new Map<string, string>();
  return {
    getItem: (k: string) => all.get(k) ?? null,
    setItem: (k: string, v: string) => void all.set(k, v),
  };
};
const coach = (storage = memory()) => new Coach(new I18n('en'), (a) => DEFAULT_KEYS[a], storage);

describe('Coach', () => {
  it('says how to walk until you do, with your own keys', () => {
    const c = coach();
    expect(c.root.hidden).toBe(true);
    c.update(idle, 2);
    expect(c.root.hidden).toBe(false);
    expect([...c.root.querySelectorAll('kbd')].map((k) => k.textContent).join('')).toContain(
      'WASD',
    );
    c.update({ ...idle, moved: true }, 0.1);
    expect(c.root.hidden).toBe(true);
  });

  it('shows one at a time, leaves room between, and only twice in all', () => {
    const storage = memory();
    const c = coach(storage);
    const driving = { ...idle, moved: true, driving: true };
    let shows = 0;
    let was = true;
    for (let i = 0; i < 600; i++) {
      c.update(driving, 0.1);
      if (was && !c.root.hidden) shows++;
      was = Boolean(c.root.hidden);
    }
    expect(shows).toBe(2);
    const later = coach(storage);
    later.update(driving, 5);
    expect(later.root.hidden).toBe(true);
  });

  it('never explains what you just did', () => {
    const c = coach();
    c.did('tasks');
    c.update({ ...idle, moved: true, hurt: true }, 5);
    expect(c.root.hidden).toBe(true);
  });

  it('puts up with a broken or missing store', () => {
    const broken = { getItem: () => '[1', setItem: () => undefined };
    const c = coach(broken);
    c.update(idle, 2);
    expect(c.root.hidden).toBe(false);
  });
});
