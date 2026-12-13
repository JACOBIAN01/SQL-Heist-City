import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMBAT_SETTINGS,
  DEFAULT_HEIST_SETTINGS,
  DEFAULT_MATCH_SETTINGS,
  PROTOCOL_VERSION,
  mapById,
  type GameMap,
} from '@heist/shared';
import { Match } from '../game/Match';
import { FakeConnection } from '../game/testing';

const city = mapById('city') as GameMap;

function setup(opening: Partial<(typeof DEFAULT_HEIST_SETTINGS)['opening']> = {}) {
  const match = new Match({
    map: city,
    settings: { ...DEFAULT_MATCH_SETTINGS, maxPlayers: 60, sandboxDummies: 0 },
    combat: DEFAULT_COMBAT_SETTINGS,
    heist: {
      ...DEFAULT_HEIST_SETTINGS,
      opening: { ...DEFAULT_HEIST_SETTINGS.opening, ...opening },
    },
    seed: 'opening-test',
  });
  const join = (name: string) => {
    const connection = new FakeConnection();
    const r = match.join(PROTOCOL_VERSION, name, connection);
    if (!r.ok) throw new Error('join failed');
    const ask = () => match.receiveJson(r.player.id, JSON.stringify({ t: 'opening' }));
    return { player: r.player, connection, ask };
  };
  return { match, join };
}

describe('the opening (46.1)', () => {
  it('puts a new player at the wheel of a moving car, with cash and the police after them', () => {
    const { match, join } = setup();
    const a = join('A');
    a.ask();
    expect(a.player.vehicleId).not.toBe(0);
    expect(a.player.cash).toBe(DEFAULT_HEIST_SETTINGS.opening.cash);
    expect(match.heist.police.starsOf(a.player)).toBe(1);
    const car = match.garage.get(a.player.vehicleId);
    expect(car?.state.speed).toBeGreaterThan(8);
    const said = a.connection.jsonOf('opening')[0];
    expect(said?.to).toBeDefined();
    // It stands on a street with room ahead: foot down for two seconds and it has hit nothing.
    const from = { x: car?.state.x ?? 0, z: car?.state.z ?? 0 };
    let seq = 0;
    for (let i = 0; i < 2 * match.tickRate; i++) {
      match.drive(
        a.player,
        Array.from({ length: 3 }, () => ({
          seq: ++seq,
          moveX: 0,
          moveY: 127,
          yaw: car?.state.yaw ?? 0,
          pitch: 0,
          buttons: 0,
          viewLagMs: 0,
        })),
      );
      match.step();
    }
    const at = car?.state ?? from;
    expect(Math.hypot(at.x - from.x, at.z - from.z)).toBeGreaterThan(20);
    expect(car?.health).toBe(car?.spec.hp);
  });

  it('comes once per player, and not to somebody already playing', () => {
    const { join } = setup();
    const a = join('A');
    a.player.banked = 10;
    a.ask();
    expect(a.player.vehicleId).toBe(0);
    a.player.banked = 0;
    a.ask();
    expect(a.player.vehicleId).not.toBe(0);
    expect(a.connection.jsonOf('opening')).toHaveLength(1);
    a.ask();
    expect(a.connection.jsonOf('opening')).toHaveLength(1);
  });

  it('lets only a few be under way at once; the rest start on foot as usual', () => {
    const { join } = setup({ slots: 2 });
    const all = ['A', 'B', 'C'].map(join);
    for (const p of all) p.ask();
    expect(all.map((p) => p.player.vehicleId !== 0)).toEqual([true, true, false]);
  });

  it('can be switched off', () => {
    const { join } = setup({ enabled: false });
    const a = join('A');
    a.ask();
    expect(a.player.vehicleId).toBe(0);
    expect(a.player.cash).toBe(0);
  });

  it('clears the car away once it is left behind', () => {
    const { match, join } = setup();
    const a = join('A');
    a.ask();
    const id = a.player.vehicleId;
    const car = match.garage.get(id);
    match.garage.stepOut(a.player);
    const far = (v: number) => (v > 0 ? -150 : 150);
    match.teleport(a.player, far(car?.state.x ?? 0), 0, far(car?.state.z ?? 0));
    for (let i = 0; i < 4 * match.tickRate; i++) match.step();
    expect(match.garage.get(id)).toBeUndefined();
  });
});
