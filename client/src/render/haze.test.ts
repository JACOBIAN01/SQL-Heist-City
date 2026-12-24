import { describe, expect, it } from 'vitest';
import { CLEAR_VISIBILITY, visibilityIn } from './haze';

describe('visibilityIn', () => {
  it('goes from clear air to what the thickest fog leaves, and never past either', () => {
    expect(visibilityIn(0, 60)).toBe(CLEAR_VISIBILITY);
    expect(visibilityIn(1, 60)).toBeCloseTo(60);
    expect(visibilityIn(-1, 60)).toBe(CLEAR_VISIBILITY);
    expect(visibilityIn(2, 60)).toBeCloseTo(60);
  });

  it('closes in more with every bit of fog', () => {
    const steps = [0, 0.1, 0.3, 0.6, 1].map((fog) => visibilityIn(fog, 60));
    expect(steps).toEqual([...steps].sort((a, b) => b - a));
  });
});
