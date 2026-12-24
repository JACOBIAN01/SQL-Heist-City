import { describe, expect, it } from 'vitest';
import { BrakeLights } from './BrakeLights';

describe('BrakeLights', () => {
  it('come on when the car slows down, stay on a moment, and go out', () => {
    const lights = new BrakeLights();
    expect(lights.update({ speed: 10 }, 0.016)).toBe(false);
    expect(lights.update({ speed: 9 }, 0.016)).toBe(true);
    expect(lights.update({ speed: 9 }, 0.016)).toBe(true);
    expect(lights.update({ speed: 9 }, 0.3)).toBe(false);
  });

  it('are on while it stands, and off when it speeds up, also backwards', () => {
    const lights = new BrakeLights();
    expect(lights.update({ speed: 0 }, 0.016)).toBe(true);
    expect(lights.update({ speed: -3 }, 0.3)).toBe(false);
    expect(lights.update({ speed: -4 }, 0.016)).toBe(false);
  });
});
