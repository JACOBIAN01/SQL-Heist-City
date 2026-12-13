import { describe, expect, it, vi } from 'vitest';
import type { CrewMessage, SquadRole } from '@heist/shared';
import { I18n } from '../../i18n/I18n';
import { CrewPlan } from './CrewPlan';
import { Moments } from './Moments';
import { OpeningRun } from './OpeningRun';

const setup = () => {
  const m = new Moments(new I18n('en'), (n) => `$${n}`);
  return { m, kind: () => (m.card.root.hidden ? undefined : m.card.root.dataset.kind) };
};
const police = (stars: number) => ({ t: 'police', stars, max: 5 }) as const;

describe('Moments', () => {
  it('shows one card at a time, the next after a short turn, and then none', () => {
    const { m, kind } = setup();
    m.handle({ t: 'opening', cash: 1500 });
    m.handle({ t: 'crew_cut', amount: 600, from: 'Ana' });
    expect(kind()).toBe('start');
    expect(m.card.root.textContent).toContain('$1500');
    m.card.update(2);
    expect(kind()).toBe('driver');
    m.card.update(4);
    expect(kind()).toBeUndefined();
  });

  it('cheers for losing the police, but not for losing them by dying or being caught', () => {
    const { m, kind } = setup();
    m.handle(police(1));
    m.handle(police(0));
    expect(kind()).toBeUndefined(); // one star is nothing to cheer about
    m.handle(police(3));
    m.died();
    m.handle(police(0));
    expect(kind()).toBeUndefined();
    m.handle(police(2));
    m.handle({ t: 'arrest', state: 'arrested', lost: 500 });
    m.handle(police(0));
    expect(kind()).toBe('caught');
    m.card.update(9);
    expect(kind()).toBeUndefined();
    m.handle(police(3));
    m.handle(police(0));
    expect(kind()).toBe('lost');
  });

  it('tells how far a jump was, what it paid and how many ramps are left', () => {
    const { m, kind } = setup();
    m.handle({ t: 'stunt', metres: 23, cash: 400, done: 2, of: 8 });
    expect(kind()).toBe('stunt');
    expect(m.card.root.textContent).toContain('23');
    expect(m.card.root.textContent).toContain('2 of 8');
    m.card.update(9);
    m.handle({ t: 'stunt', metres: 23, cash: 0, done: 2, of: 8 });
    expect(m.card.root.textContent).not.toContain('$');
  });

  it('says once that the cash is yours, then that it is home', () => {
    const { m, kind } = setup();
    const acts = (act: 'getaway' | 'complete', take: number) =>
      ({ t: 'acts', act, intel: 0, intelMax: 3, take }) as const;
    m.handle(acts('getaway', 4000));
    expect(kind()).toBe('vault');
    m.card.update(9);
    m.handle(acts('getaway', 9000)); // a second bag of the same vault
    expect(kind()).toBeUndefined();
    m.handle(acts('complete', 9000));
    m.handle({
      t: 'payout',
      outcome: 'complete',
      bank: 'bank-1',
      total: 9000,
      lines: [],
      mastery: 0,
    });
    expect(kind()).toBe('score');
  });
});

describe('CrewPlan', () => {
  const plan = (role: SquadRole | null) => new CrewPlan(new I18n('en'), () => role);
  const crew = (over: Partial<CrewMessage> = {}): CrewMessage => ({
    t: 'crew',
    bank: 'bank-1',
    stage: 'inside',
    at: { x: 4, z: 8 },
    car: false,
    ...over,
  });

  it('gives each role its part, and says when the car is there', () => {
    const roles = ['hacker', 'driver', 'enforcer', 'lookout', null] as const;
    const lines = roles.map((r) => {
      const p = plan(r);
      p.update(crew());
      return p.root.textContent;
    });
    expect(new Set(lines).size).toBe(5);
    const p = plan('hacker');
    p.update(crew({ stage: 'pickup', car: true }));
    expect(p.root.textContent).toContain('waiting');
    expect(p.door).toEqual({ x: 4, z: 8 });
    p.update(crew({ stage: 'done' }));
    expect(p.root.hidden).toBe(true);
    expect(p.door).toBeUndefined();
  });
});

describe('OpeningRun', () => {
  const run = (stored: string | null = null, allowed = true) => {
    const storage = { getItem: () => stored, setItem: vi.fn() };
    const ask = vi.fn();
    const aim = vi.fn();
    return { o: new OpeningRun({ storage, allowed, ask, aim }), storage, ask, aim };
  };

  it('asks at the first click, keeps the story back, and lets it go once the cash is gone', () => {
    const { o, storage, ask, aim } = run();
    const scene = vi.fn();
    o.after(scene);
    o.begin();
    o.begin();
    expect(ask).toHaveBeenCalledTimes(1);
    o.started({ x: 1, z: 2 });
    expect(storage.setItem).toHaveBeenCalled();
    o.carrying(1500);
    o.update(60);
    expect(scene).not.toHaveBeenCalled();
    o.carrying(0);
    expect(scene).toHaveBeenCalledTimes(1);
    expect(aim.mock.calls).toEqual([[{ x: 1, z: 2 }], [undefined]]);
  });

  it('starts the match as usual when the server has no place for it', () => {
    const { o, aim } = run();
    const scene = vi.fn();
    o.after(scene);
    o.begin();
    o.update(1);
    expect(scene).not.toHaveBeenCalled();
    o.update(1.5);
    expect(scene).toHaveBeenCalledTimes(1);
    expect(aim).not.toHaveBeenCalled();
  });

  it('leaves everybody alone who had theirs, or is in the tutorial', () => {
    for (const { o, ask } of [run('1'), run(null, false)]) {
      const scene = vi.fn();
      o.after(scene);
      o.begin();
      expect(ask).not.toHaveBeenCalled();
      expect(scene).toHaveBeenCalledTimes(1);
    }
  });
});
