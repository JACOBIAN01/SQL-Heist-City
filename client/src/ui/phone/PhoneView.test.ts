import { describe, expect, it, vi } from 'vitest';
import { ACTIONS, DEFAULT_KEYS } from '@heist/shared';
import { I18n } from '../../i18n/I18n';
import { PHONE_APPS, PhoneView } from './PhoneView';

const setup = () => {
  const launch = vi.fn();
  const toggled = vi.fn();
  const phone = new PhoneView(new I18n('en'), launch, toggled);
  document.body.append(phone.root);
  return { phone, launch, toggled };
};

describe('PhoneView', () => {
  it('comes out and goes away, and says so', () => {
    const { phone, toggled } = setup();
    expect(phone.isOpen).toBe(false);
    phone.toggle();
    expect(phone.isOpen).toBe(true);
    phone.toggle();
    expect(toggled.mock.calls).toEqual([[true], [false]]);
  });

  it('is worked with the arrows and Enter, and puts itself away when an app opens', () => {
    const { phone, launch } = setup();
    expect(phone.key('Enter')).toBe(false); // in the pocket: the key is not its
    phone.toggle();
    expect(phone.key('ArrowRight')).toBe(true);
    phone.key('ArrowDown');
    phone.key('ArrowUp');
    phone.key('ArrowUp'); // nothing above: stays
    phone.key('Enter');
    expect(launch).toHaveBeenCalledWith('map');
    expect(phone.isOpen).toBe(false);
  });

  it('leaves walking keys to the game', () => {
    const { phone } = setup();
    phone.toggle();
    expect(phone.key('KeyW')).toBe(false);
    expect(phone.key('Backspace')).toBe(true);
    expect(phone.isOpen).toBe(false);
  });

  it('opens an app by click', () => {
    const { phone, launch } = setup();
    phone.toggle();
    phone.root.querySelector<HTMLElement>('[data-app="skills"]')?.click();
    expect(launch).toHaveBeenCalledWith('skills');
  });

  it('has every screen that no longer has a key of its own', () => {
    const onPhone = new Set(PHONE_APPS.map((a) => a.action));
    const silent = ACTIONS.filter((a) => DEFAULT_KEYS[a].length === 0);
    expect(silent.filter((a) => !onPhone.has(a))).toEqual([]);
    expect(silent.length).toBeGreaterThan(8);
  });
});
