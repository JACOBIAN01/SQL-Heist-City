import { describe, expect, it } from 'vitest';
import { legsFor, selectAnimation, thresholdsFor } from './animation';

const t = thresholdsFor(4, 7);

describe('selectAnimation', () => {
  it.each([
    [{ speed: 0, crouching: false, onGround: true }, 'idle'],
    [{ speed: 1.5, crouching: false, onGround: true }, 'walk'],
    [{ speed: 4, crouching: false, onGround: true }, 'jog'],
    [{ speed: 6.5, crouching: false, onGround: true }, 'sprint'],
    [{ speed: 0, crouching: true, onGround: true }, 'crouch'],
    [{ speed: 2, crouching: true, onGround: true }, 'crouchWalk'],
    [{ speed: 6, crouching: false, onGround: false }, 'air'],
  ] as const)('%j → %s', (motion, expected) => {
    expect(selectAnimation(motion, t)).toBe(expected);
  });
});

describe('legsFor', () => {
  it('turns the legs toward sideways travel', () => {
    expect(legsFor(Math.PI / 2)).toEqual({ turn: Math.PI / 2, backwards: false });
  });

  it('walks in reverse rather than twisting the waist past a right angle', () => {
    const back = legsFor(Math.PI);
    expect(back.backwards).toBe(true);
    expect(back.turn).toBeCloseTo(0);
    expect(legsFor(-2.5).turn).toBeCloseTo(Math.PI - 2.5);
  });
});
