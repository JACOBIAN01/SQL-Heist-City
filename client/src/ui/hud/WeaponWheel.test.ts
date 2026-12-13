import { describe, expect, it, vi } from 'vitest';
import { WeaponHand } from '../../game/WeaponHand';
import { WeaponWheel } from './WeaponWheel';

describe('WeaponWheel', () => {
  const setup = () => {
    const choose = vi.fn();
    return { choose, wheel: new WeaponWheel(document.body, choose) };
  };

  it('holds the gun pointed at when let go', () => {
    const { wheel, choose } = setup();
    wheel.open(['pistol', 'rifle'], '');
    wheel.point(60, -40); // the first slot clockwise from the top
    expect(wheel.root.querySelector('.picked')?.getAttribute('aria-label')).toBe(
      wheel.root.querySelectorAll('.wheel-slot')[1]?.getAttribute('aria-label'),
    );
    wheel.close(true);
    expect(choose).toHaveBeenCalledWith('pistol');
    expect(wheel.isOpen).toBe(false);
  });

  it('keeps what you have when you point nowhere, and shows what you could earn', () => {
    const { wheel, choose } = setup();
    wheel.open(['pistol'], 'pistol');
    wheel.point(3, 2);
    wheel.close(true);
    expect(choose).toHaveBeenLastCalledWith('pistol');
    wheel.open(['pistol'], 'pistol');
    wheel.point(0, 90); // a gun not owned
    expect(wheel.root.textContent).toContain('Solve a question');
    choose.mockClear();
    wheel.close(true);
    expect(choose).not.toHaveBeenCalled();
  });
});

describe('WeaponHand', () => {
  const setup = (held: number, owned: string[]) => {
    const equip = vi.fn();
    const hand = new WeaponHand({ held: () => held, equip });
    hand.owned = owned;
    return { hand, equip };
  };

  it('puts the gun in hand away with its own key, and ignores guns not owned', () => {
    const { hand, equip } = setup(1, ['pistol']);
    hand.toggle('pistol');
    expect(equip).toHaveBeenLastCalledWith('');
    hand.toggle('rifle');
    hand.hold('rifle');
    expect(equip).toHaveBeenCalledTimes(1);
  });

  it('goes to the next gun owned, round and round', () => {
    const { hand, equip } = setup(4, ['pistol', 'rifle']);
    hand.cycle(1);
    expect(equip).toHaveBeenLastCalledWith('pistol');
  });
});
