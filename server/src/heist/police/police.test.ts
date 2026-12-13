import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMBAT_SETTINGS,
  DEFAULT_HEIST_SETTINGS,
  DEFAULT_MATCH_SETTINGS,
  PROTOCOL_VERSION,
  mapById,
  type ArrestMessage,
  type CityLayout,
  type GameMap,
  type HeistSettings,
  type PoliceMessage,
  type SpikesMessage,
} from '@heist/shared';
import { Match } from '../../game/Match';
import { FakeConnection } from '../../game/testing';
import { nextLeg } from './PatrolDriver';
import { SearchArea } from './SearchArea';
import { inPublic } from './Witnesses';

const city = mapById('city') as GameMap;
const layout = city.city as CityLayout;
const defaults = DEFAULT_HEIST_SETTINGS.police;

function setup(police: Partial<HeistSettings['police']> = {}) {
  const match = new Match({
    map: city,
    settings: { ...DEFAULT_MATCH_SETTINGS, maxPlayers: 20, sandboxDummies: 0 },
    combat: { ...DEFAULT_COMBAT_SETTINGS, spawnProtectionSec: 0 },
    heist: {
      ...DEFAULT_HEIST_SETTINGS,
      police: { ...defaults, ...police },
      guards: { ...DEFAULT_HEIST_SETTINGS.guards, perBankTier: {} },
    },
    seed: 'police-44',
  });
  const join = (at: { x: number; y?: number; z: number }) => {
    const connection = new FakeConnection();
    const r = match.join(PROTOCOL_VERSION, 'P', connection);
    if (!r.ok) throw new Error('join failed');
    const put = () => match.teleport(r.player, at.x, at.y ?? 0, at.z);
    put();
    return { player: r.player, connection, put };
  };
  const seconds = (n: number, each?: () => void) => {
    for (let i = 0; i < n * match.tickRate; i++) {
      match.step();
      each?.();
    }
  };
  seconds(20); // the first round starts: a clean slate
  const last = <T>(c: FakeConnection, t: Parameters<FakeConnection['jsonOf']>[0]) =>
    c.jsonOf(t).at(-1) as unknown as T | undefined;
  return { match, join, seconds, police: match.heist.police, last };
}

/** A street corner spot well inside the city. */
const STREET = { x: -32, z: 0 };
/** In the middle of a block: no street, no passers-by. */
const inner = layout.blocks[12]?.inner ?? { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };

describe('finding the way over the streets', () => {
  it('goes to the corner first and then down the right street', () => {
    const [x0, x1] = layout.streetLinesX as [number, number];
    const [z0, z1] = layout.streetLinesZ as [number, number];
    const goal = { x: x1, z: z1 - 25 };
    const first = nextLeg(layout, { x: x0, z: z0 + 25 }, goal);
    expect(first.vertical).toBe(true);
    expect(first.corner).toBe(true);
    const second = nextLeg(layout, { x: x0 + 10, z: first.to }, goal);
    expect(second).toMatchObject({ vertical: false, to: x1, corner: true });
    expect(nextLeg(layout, { x: x1, z: first.to }, goal)).toMatchObject({
      vertical: true,
      line: x1,
      to: goal.z,
      corner: false,
    });
  });
});

describe('patrol cars (44.1)', () => {
  it('bring the officers: the car drives up with its siren on and they get out', () => {
    const { match, join, seconds, police } = setup({ arrestSeconds: 30 });
    const a = join(STREET);
    police.crime(a.player, 'lock');
    seconds(0.2);
    const [officer] = police.officers();
    const car = match.garage.get(officer?.vehicleId ?? 0);
    if (!officer || !car) throw new Error('no patrol car');
    expect(car.siren).toBe(true);
    const from = Math.hypot(car.state.x - STREET.x, car.state.z - STREET.z);
    expect(from).toBeGreaterThan(40);
    let fastest = 0;
    seconds(25, () => {
      a.player.hp = 100;
      fastest = Math.max(fastest, car.state.speed);
    });
    expect(fastest).toBeGreaterThan(8);
    expect(officer.vehicleId).toBe(0);
    expect(Math.hypot(officer.body.x - STREET.x, officer.body.z - STREET.z)).toBeLessThan(20);
  });

  it('are taken away when nobody is wanted and nobody is near', () => {
    const { match, join, seconds, police } = setup();
    const a = join(STREET);
    const before = [...match.garage.all()].length;
    police.crime(a.player, 'lock');
    seconds(1);
    expect([...match.garage.all()].length).toBe(before + 1);
    police.clear(a.player);
    match.teleport(a.player, STREET.x, 0, STREET.z + 1);
    seconds(2);
    match.leave(a.player.id);
    seconds(2);
    expect([...match.garage.all()].length).toBe(before);
  });
});

describe('the search area (44.2)', () => {
  it('loses a star outside it, and only slowly inside', () => {
    const run = (distance: number) => {
      const area = new SearchArea({ x: 0, z: 0 });
      for (let t = 0; t < 200; t++)
        if (area.unseen({ x: distance, z: 0 }, 1, 1, defaults)) return t + 1;
      return Infinity;
    };
    expect(run(200)).toBe(defaults.escapeSeconds);
    expect(run(5)).toBe(defaults.escapeSeconds / defaults.hidingShare);
  });

  it('is where the player was last seen, and tells them so', () => {
    const { match, join, seconds, police, last } = setup({ perStar: 0 });
    const a = join(STREET);
    police.crime(a.player, 'lock');
    match.teleport(a.player, 120, 0, 96);
    seconds(1);
    const told = last<PoliceMessage>(a.connection, 'police');
    expect(told?.seen).toBe(false);
    expect(told?.area).toMatchObject({ x: STREET.x, z: STREET.z });
    seconds(defaults.escapeSeconds);
    expect(police.starsOf(a.player)).toBe(0);
  });
});

describe('witnesses (44.3)', () => {
  it('know a street from the inside of a block', () => {
    expect(inPublic(layout, { ...STREET, y: 0 })).toBe(true);
    expect(inPublic(layout, { ...STREET, y: 12 })).toBe(false);
    const middle = { x: (inner.minX + inner.maxX) / 2, y: 0, z: (inner.minZ + inner.maxZ) / 2 };
    expect(inPublic(layout, middle)).toBe(false);
  });

  it('make an unseen crime cost nothing, and a crime in the street a star when the call is made', () => {
    const { join, seconds, police, last } = setup({ callSeconds: 2 });
    const roof = join({ x: 0, y: 60, z: 0 });
    police.report(roof.player, 'kill');
    seconds(3);
    expect(police.starsOf(roof.player)).toBe(0);
    expect(last(roof.connection, 'witness')).toBeUndefined();
    const street = join(STREET);
    police.report(street.player, 'kill');
    expect(last(street.connection, 'witness')).toBeDefined();
    expect(police.starsOf(street.player)).toBe(0);
    seconds(2.2);
    expect(police.starsOf(street.player)).toBe(1);
  });

  it('cannot call when they were brought down first', () => {
    const { match, join, seconds, police } = setup({ callSeconds: 2 });
    const x = 20;
    const a = join({ x, y: 60, z: 0 });
    const witness = join({ x: x + 3, y: 60, z: 0 });
    police.report(a.player, 'kill');
    match.damage(witness.player, 999, witness.player);
    seconds(3, a.put);
    expect(police.starsOf(a.player)).toBe(0);
  });
});

describe('arrests (44.4)', () => {
  it('take somebody who stands still: half the cash and the guns, and a fresh start', () => {
    const { match, join, seconds, police, last } = setup();
    const a = join(STREET);
    a.player.cash = 1000;
    police.crime(a.player, 'lock');
    seconds(40, () => undefined);
    const told = a.connection.jsonOf('arrest') as unknown as ArrestMessage[];
    expect(told.map((m) => m.state)).toEqual(['holding', 'arrested']);
    expect(told.at(-1)?.lost).toBe(500);
    expect(a.player.cash).toBe(500);
    expect(a.player.alive).toBe(true);
    expect(a.player.hp).toBeGreaterThan(0);
    expect(police.starsOf(a.player)).toBe(0);
    expect(Math.hypot(a.player.body.x - STREET.x, a.player.body.z - STREET.z)).toBeGreaterThan(5);
    expect(last<PoliceMessage>(a.connection, 'police')?.stars).toBe(0);
    expect(match.heist.police.officers()).toHaveLength(0);
  });
});

describe('five stars (44.5)', () => {
  const wanted = (police: Partial<HeistSettings['police']> = {}) => {
    const s = setup({ perStar: 0, ...police });
    const a = s.join(STREET);
    for (let i = 0; i < 5; i++) s.police.crime(a.player, 'lock');
    s.seconds(0.3);
    return { ...s, a };
  };

  it('lay spikes that flatten the tyres of a car, with room to steer round', () => {
    const { match, seconds, last, a } = wanted();
    const strip = last<SpikesMessage>(a.connection, 'spikes')?.strips[0];
    if (!strip) throw new Error('no spikes');
    expect(strip.length).toBeLessThan(layout.settings.streetWidth - 2);
    const car = [...match.garage.all()].find((c) => !c.traffic && !c.patrol);
    if (!car) throw new Error('no car');
    const put = (side: number) => {
      Object.assign(car.state, {
        x: strip.x + Math.cos(strip.yaw) * side,
        z: strip.z - Math.sin(strip.yaw) * side,
        yaw: strip.yaw,
        speed: 10,
      });
    };
    put(strip.length / 2 + 1.5);
    match.step();
    expect(car.flat).toBe(false);
    put(0);
    match.step();
    expect(car.flat).toBe(true);
    expect(car.handling.maxSpeed).toBeLessThan(car.spec.maxSpeed);
    match.heist.police.clear(a.player);
    seconds(0.1);
    expect(last<SpikesMessage>(a.connection, 'spikes')?.strips).toEqual([]);
  });

  it('send a helicopter that finds somebody in the open but not under a roof', () => {
    const { match, seconds, police, last, a } = wanted();
    seconds(14);
    const found = last<PoliceMessage>(a.connection, 'police');
    expect(found?.seen).toBe(true);
    // Under a roof it loses them.
    const roofed = layout.blocks
      .flatMap((b) => b.lots)
      .flatMap((l) => l.buildings)
      .map(({ rect: r }) => ({ x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 }))
      .sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z))[0];
    if (!roofed) throw new Error('no building');
    match.teleport(a.player, roofed.x, 0, roofed.z);
    seconds(1);
    expect(last<PoliceMessage>(a.connection, 'police')?.seen).toBe(false);
    police.clear(a.player);
    seconds(0.5);
    expect(last<{ list: unknown[] }>(a.connection, 'helicopters')?.list).toEqual([]);
  });
});
