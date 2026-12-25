import { describe, expect, it } from 'vitest';
import { SkyWay } from './SkyWay';

const TOWER = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
const inside = (p: { x: number; z: number }) => Math.abs(p.x) < 16 && Math.abs(p.z) < 16;

describe('SkyWay', () => {
  const fly = (way: SkyWay, from: [number, number], to: [number, number]) => {
    const at = { x: from[0], z: from[1] };
    let through = false;
    for (let i = 0; i < 600; i++) {
      way.move(at, to[0], to[1], 3.5 / 60);
      through ||= inside(at);
    }
    return { at, through };
  };

  it('flies straight where nothing stands', () => {
    const { at, through } = fly(new SkyWay(), [-40, 0], [40, 0]);
    expect(at.x).toBeCloseTo(40, 3);
    expect(through).toBe(true);
  });

  it('goes round a tower to what is behind it', () => {
    for (const from of [
      [-40, 0],
      [-40, 5],
      [-40, -9],
      [0, 40],
    ] as [number, number][]) {
      const to: [number, number] = [-from[0], -from[1]];
      const { at, through } = fly(new SkyWay([TOWER]), from, to);
      expect(through).toBe(false);
      expect(Math.hypot(at.x - to[0], at.z - to[1])).toBeLessThan(0.1);
    }
  });

  it('waits beside a tower when it is sent into one', () => {
    const { at, through } = fly(new SkyWay([TOWER]), [40, 3], [6, 1]);
    expect(through).toBe(false);
    expect(at.x).toBeCloseTo(16.5, 1);
  });
});
