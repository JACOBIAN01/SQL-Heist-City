import { describe, expect, it } from 'vitest';
import { lightRoomNear, litRoom, type Room } from './rooms';

const at = (x: number, height: number): Room => ({
  minX: x,
  minZ: 0,
  maxX: x + 10,
  maxZ: 10,
  height,
});

describe('lightRoomNear', () => {
  const rooms = [at(0, 6), at(100, 9)];

  it('lights the room you are in, or the nearest one', () => {
    lightRoomNear(rooms, 5, 5);
    expect(litRoom.walls.toArray()).toEqual([0, 0, 10, 10]);
    expect(litRoom.height()).toBe(6);
    lightRoomNear(rooms, 90, 40);
    expect(litRoom.walls.toArray()).toEqual([100, 0, 110, 10]);
    expect(litRoom.height()).toBe(9);
  });

  it('leaves things as they are on a map without rooms', () => {
    lightRoomNear(rooms, 5, 5);
    lightRoomNear([], 90, 40);
    expect(litRoom.height()).toBe(6);
  });
});
