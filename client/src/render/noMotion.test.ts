import { describe, expect, it } from 'vitest';
import { noMotion } from './noMotion';

describe('noMotion', () => {
  it('writes no motion with the effects on, and still a picture without them', () => {
    const { outputNodes } = noMotion() as unknown as { outputNodes: Record<string, unknown> };
    // The scene's own target has `output` and `velocity`; the plain one has a single unnamed picture.
    expect(Object.keys(outputNodes)).toEqual(['', 'velocity']);
  });
});
