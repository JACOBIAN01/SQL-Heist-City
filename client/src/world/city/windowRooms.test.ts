import { describe, expect, it } from 'vitest';
import { roomsAwake } from './windowRooms';

describe('roomsAwake', () => {
  it('has most rooms lit in the evening and few before dawn', () => {
    expect(roomsAwake(19)).toBeCloseTo(0.72);
    expect(roomsAwake(4)).toBeLessThan(0.15);
    expect(roomsAwake(23)).toBeLessThan(roomsAwake(21));
  });

  it('runs on through midnight without a jump', () => {
    expect(roomsAwake(23.999)).toBeCloseTo(roomsAwake(0), 2);
    expect(roomsAwake(25)).toBeCloseTo(roomsAwake(1));
    for (let h = 0; h < 24; h += 0.1)
      expect(Math.abs(roomsAwake(h + 0.1) - roomsAwake(h))).toBeLessThan(0.05);
  });
});
