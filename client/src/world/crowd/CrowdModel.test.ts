import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ATMOSPHERE_SETTINGS,
  mapById,
  type AtmosphereSettings,
  type CityLayout,
} from '@heist/shared';
import { CrowdModel, pointOn, ringOf } from './CrowdModel';
import { crossingsIn, placesIn } from './places';

const city = mapById('city')?.city as CityLayout;
const settings =
  (over: Partial<AtmosphereSettings['crowd']> = {}) =>
  () => ({ ...DEFAULT_ATMOSPHERE_SETTINGS.crowd, ...over });
const all = (c: CrowdModel) => [...c.near({ x: 0, z: 0 }, 10_000)];

describe('rings', () => {
  const ring = ringOf({ minX: 0, minZ: 0, maxX: 20, maxZ: 10 }, 1);
  it('is the outline pulled in, and walks it round and back to the start', () => {
    expect(ring.length).toBeCloseTo(2 * (18 + 8));
    expect(pointOn(ring, 0)).toMatchObject({ x: 1, z: 1 });
    expect(pointOn(ring, 18)).toMatchObject({ x: 19, z: 1 });
    expect(pointOn(ring, ring.length).x).toBeCloseTo(1);
    expect(pointOn(ring, -1).z).toBeCloseTo(2); // wraps backwards up the last side
  });

  it('faces along the side being walked', () => {
    expect(pointOn(ring, 5).heading).toBeCloseTo(Math.PI / 2); // along +x
    expect(pointOn(ring, 20).heading).toBeCloseTo(0); // along +z
  });
});

describe('CrowdModel', () => {
  it('puts the asked number of people on the sidewalks, the same every time for a city', () => {
    const a = new CrowdModel(city, settings({ count: 120 }), 'x');
    expect(a.size).toBe(120);
    expect(all(a).map((p) => [p.x, p.z])).toEqual(
      all(new CrowdModel(city, settings({ count: 120 }), 'x')).map((p) => [p.x, p.z]),
    );
    expect(all(new CrowdModel(city, settings({ count: 120 }), 'y')).map((p) => p.x)).not.toEqual(
      all(a).map((p) => p.x),
    );
    expect(new CrowdModel(city, settings({ count: 0 }), 'x').size).toBe(0);
  });

  /** The block somebody is on, sidewalk included. */
  const blockAt = ({ x, z }: { x: number; z: number }) =>
    city.blocks.find(({ outer: r }) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ);
  const walkFor = (crowd: CrowdModel, seconds: number, from = 0) => {
    for (let i = 0; i < seconds * 10; i++) crowd.update(0.1, [], from + i / 10);
  };

  it('keeps everyone on the sidewalk, but for those who cross at a corner', () => {
    const crowd = new CrowdModel(city, settings({ count: 300 }), 'x');
    walkFor(crowd, 90);
    let crossing = 0;
    for (const p of all(crowd)) {
      const r = blockAt(p)?.outer;
      if (r) {
        const in_ = Math.min(p.x - r.minX, r.maxX - p.x, p.z - r.minZ, r.maxZ - p.z);
        expect(in_, `${p.x},${p.z}`).toBeLessThan(city.settings.sidewalkWidth);
        if (in_ > 0.4) expect(p.y).toBeCloseTo(0.15);
        continue;
      }
      crossing++;
      expect(p.move).not.toBe('talk');
      // On the bars of a crossing, which lie within four metres of the corner.
      const near = city.blocks.some(({ outer: b }) =>
        [b.minX, b.maxX].some((x) =>
          [b.minZ, b.maxZ].some((z) => Math.min(Math.abs(p.x - x), Math.abs(p.z - z)) < 4),
        ),
      );
      expect(near).toBe(true);
    }
    expect(crossing).toBeGreaterThan(0);
  });

  it('steps off the kerb only while the light lets them get across', () => {
    const crowd = new CrowdModel(city, settings({ count: 300 }), 'x');
    const greens = crossingsIn(city).flat(2);
    // Somewhere in the city it is always green; at any one crossing it is not.
    for (const { greenLeft } of greens) {
      const times = Array.from({ length: 28 }, (_, t) => greenLeft(t));
      expect(Math.max(...times)).toBeGreaterThan(10);
      expect(times.filter((left) => left === 0).length).toBeGreaterThan(10);
    }
    // With the clock standing still nobody is let go who was not let go at once.
    for (let i = 0; i < 1200; i++) crowd.update(0.1, [], 0);
    const waiting = all(crowd).filter((p) => p.act === 'idle').length;
    expect(waiting).toBeGreaterThan(60);
  });

  it('has people talk in pairs, face to face, one listening while the other speaks', () => {
    const crowd = new CrowdModel(city, settings({ count: 100 }), 'x');
    const [a, b] = all(crowd);
    if (!a || !b) throw new Error('nobody there');
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(0.95);
    expect(Math.cos(a.heading - b.heading)).toBeCloseTo(-1);
    expect(Math.atan2(b.x - a.x, b.z - a.z)).toBeCloseTo(
      Math.atan2(Math.sin(a.heading), Math.cos(a.heading)),
    );
    expect(a.move).not.toBe(b.move);
  });

  it('has people sit and wait where there is something to sit on, until a shot is fired', () => {
    const places = placesIn(city);
    expect(places.seats.length).toBeGreaterThan(20);
    expect(places.stops.length).toBeGreaterThan(5);
    const crowd = new CrowdModel(city, settings({ count: 300 }), 'x', places);
    walkFor(crowd, 20);
    const seated = all(crowd).filter((p) => p.move === 'seated' || p.move === 'seatedLook');
    expect(seated.length).toBeGreaterThan(8);
    const [someone] = seated;
    if (!someone) throw new Error('nobody sits');
    crowd.alarm(someone.x + 5, someone.z);
    crowd.update(0.1);
    expect(all(crowd)[someone.id]).toMatchObject({ act: 'run', move: 'run' });
    walkFor(crowd, 3);
    const now = all(crowd)[someone.id];
    expect(Math.hypot((now?.x ?? 0) - someone.x, (now?.z ?? 0) - someone.z)).toBeGreaterThan(5);
  });

  it('strolls at walking pace', () => {
    const crowd = new CrowdModel(city, settings({ count: 1 }), 'x');
    const [before] = all(crowd);
    crowd.update(1);
    const [after] = all(crowd);
    const moved = Math.hypot(
      (after?.x ?? 0) - (before?.x ?? 0),
      (after?.z ?? 0) - (before?.z ?? 0),
    );
    expect(moved).toBeGreaterThan(0.5);
    expect(moved).toBeLessThan(2.1); // walkSpeed × pace, never a run
  });

  it('runs away from a shot it can hear, faster, then goes back to strolling', () => {
    const crowd = new CrowdModel(
      city,
      settings({ count: 60, hearRadius: 400, fleeSeconds: 5 }),
      'x',
    );
    const start = all(crowd);
    const shot = { x: start[0]?.x ?? 0, z: start[0]?.z ?? 0 };
    crowd.alarm(shot.x, shot.z);
    expect(all(crowd).every((p) => p.fleeing)).toBe(true);
    const dist = (c: CrowdModel) => all(c).map((p) => Math.hypot(p.x - shot.x, p.z - shot.z));
    const before = dist(crowd);
    crowd.update(1);
    const after = dist(crowd);
    // Most people are further from the shot after a second of running.
    const further = after.filter((d, i) => d > (before[i] ?? 0)).length;
    expect(further).toBeGreaterThan(after.length * 0.6);
    crowd.update(10);
    expect(all(crowd).some((p) => p.fleeing)).toBe(false);
  });

  it('ignores a shot too far away to hear', () => {
    const crowd = new CrowdModel(city, settings({ count: 50, hearRadius: 10 }), 'x');
    crowd.alarm(1e6, 1e6);
    expect(all(crowd).some((p) => p.fleeing)).toBe(false);
  });

  it('lists only the people near the viewer', () => {
    const crowd = new CrowdModel(city, settings({ count: 300 }), 'x');
    const here = { x: 0, z: 0 };
    const near = [...crowd.near(here, 60)];
    expect(near.length).toBeLessThan(300);
    for (const p of near) expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(60);
  });

  const quiet = () => new CrowdModel(city, settings({ count: 80 }), 'x');
  const still = { yaw: 0, length: 4.2, width: 1.8 };

  it('jumps out of the way of a car that comes at them, and gets up again', () => {
    const crowd = quiet();
    const people = all(crowd);
    // Somebody by themselves: friends would jump too.
    const someone = people.find(
      (p) =>
        p.act === 'walk' && people.every((q) => q === p || Math.hypot(q.x - p.x, q.z - p.z) > 15),
    );
    if (!someone) throw new Error('nobody there');
    const shouted: number[] = [];
    crowd.onShout = (x) => shouted.push(x);
    // Seven metres away, coming straight at them.
    crowd.update(0.001, [{ ...still, x: someone.x, z: someone.z + 7, vx: 0, vz: -12 }]);
    const at = (c: CrowdModel) => all(c)[someone.id];
    expect(at(crowd)?.act).toBe('down');
    expect(shouted).toHaveLength(1);
    for (let i = 0; i < 20; i++) crowd.update(0.05);
    expect(Math.abs((at(crowd)?.x ?? 0) - someone.x)).toBeGreaterThan(0.8);
    for (let i = 0; i < 20; i++) crowd.update(0.05);
    expect(at(crowd)?.act).toBe('run');
    for (let i = 0; i < 400; i++) crowd.update(0.05);
    expect(['walk', 'idle']).toContain(at(crowd)?.act);
  });

  it('is thrown by a car it could not avoid, and never dies', () => {
    const crowd = quiet();
    const someone = all(crowd)[0];
    if (!someone) throw new Error('nobody there');
    crowd.update(0.001, [{ ...still, x: someone.x, z: someone.z + 1, vx: 0, vz: -12 }]);
    expect(all(crowd)[someone.id]?.downLeft).toBeGreaterThan(3);
    for (let i = 0; i < 80; i++) crowd.update(0.05);
    expect(all(crowd)[someone.id]?.act).toBe('run');
    expect(crowd.size).toBe(80);
  });

  it('does not mind a car that crawls or goes by in its lane', () => {
    const crowd = quiet();
    const someone = all(crowd)[0];
    if (!someone) throw new Error('nobody there');
    crowd.update(0.001, [
      { ...still, x: someone.x, z: someone.z + 3, vx: 0, vz: -2 },
      { ...still, x: someone.x + 4, z: someone.z + 3, vx: 0, vz: -15 },
    ]);
    expect(all(crowd)[someone.id]?.act).not.toBe('down');
  });

  it('goes down to a fist in reach and to a bullet that would have found them', () => {
    const crowd = quiet();
    const [a, b] = all(crowd);
    if (!a || !b) throw new Error('nobody there');
    expect(crowd.punch(a.x, a.z + 1.2, Math.PI)).toBe(false); // facing away
    expect(crowd.punch(a.x, a.z + 1.2, 0)).toBe(true);
    crowd.bullet({ x: b.x - 10, y: 1.5, z: b.z }, { x: b.x + 10, y: 1.5, z: b.z });
    expect(all(crowd)[b.id]?.act).toBe('down');
  });

  it('puts the driver of a taken car on the road without adding anybody', () => {
    const crowd = quiet();
    crowd.throwOut(0, 33, 2, 0);
    const [landed] = [...crowd.near({ x: 0, z: 33 }, 0.5)];
    expect(landed?.act).toBe('down');
    expect(crowd.size).toBe(80);
  });
});
