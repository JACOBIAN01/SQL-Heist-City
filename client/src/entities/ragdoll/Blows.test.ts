import { describe, expect, it } from 'vitest';
import { Blows } from './Blows';

const places: Record<number, { x: number; y: number; z: number }> = {
  1: { x: 0, y: 0, z: 0 },
  2: { x: 10, y: 0, z: 0 },
};
const make = () => new Blows((id) => places[id]);
const shot = {
  e: 'shot',
  shooter: 1,
  endX: 10,
  endY: 1.4,
  endZ: 0,
  hit: 'head',
  target: 2,
} as const;

describe('Blows', () => {
  it('throws the part that was shot away from the shooter', () => {
    const blows = make();
    blows.onEvent(shot, 0);
    const blow = blows.take(2, 1, false, 50);
    expect(blow?.to).toBe('head');
    expect(blow?.velocity.x).toBeGreaterThan(2);
    expect(blow?.velocity.z).toBeCloseTo(0);
  });

  it('forgets an old hit, and one that was already used', () => {
    const blows = make();
    blows.onEvent(shot, 0);
    expect(blows.take(2, 1, false, 5000)).toBeUndefined();
    blows.onEvent(shot, 0);
    blows.take(2, 1, false, 10);
    expect(blows.take(2, 1, false, 20)).toBeUndefined();
  });

  it('lifts whoever stands near a blast, and lets a bumper take the legs', () => {
    const blows = make();
    blows.onEvent({ e: 'blast', x: 7, y: 0, z: 0 }, 0);
    expect(blows.take(2, 1, false, 100)?.velocity.y).toBeGreaterThan(1);
    expect(blows.take(2, 1, true, 5000)?.to).toBe('pelvis');
  });
});
