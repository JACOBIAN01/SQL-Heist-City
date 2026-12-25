import { describe, expect, it } from 'vitest';
import { alarmNow, lightRoomNear, litRoom, ringAlarm, type Room } from './rooms';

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
    expect(lightRoomNear(rooms, 5, 5)).toBe(rooms[0]);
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

describe('ringAlarm', () => {
  it('fades in quickly and out slowly, and stays between nothing and all', () => {
    for (let i = 0; i < 10; i++) ringAlarm(true, 0.1);
    expect(alarmNow()).toBe(1);
    ringAlarm(false, 0.1);
    expect(alarmNow()).toBeCloseTo(0.9);
    for (let i = 0; i < 20; i++) ringAlarm(false, 0.1);
    expect(alarmNow()).toBe(0);
  });
});
