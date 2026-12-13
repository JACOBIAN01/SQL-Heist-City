import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMBAT_SETTINGS,
  DEFAULT_HEIST_SETTINGS,
  DEFAULT_MATCH_SETTINGS,
  PROTOCOL_VERSION,
  mapById,
  type GameMap,
  type Ramp,
} from '@heist/shared';
import { Match } from '../game/Match';
import { FakeConnection } from '../game/testing';

const city = mapById('city') as GameMap;
const ramps = city.ground?.ramps ?? [];
const { cash, allBonus } = DEFAULT_HEIST_SETTINGS.stunts;

function setup() {
  const match = new Match({
    map: city,
    settings: { ...DEFAULT_MATCH_SETTINGS, sandboxDummies: 0 },
    combat: DEFAULT_COMBAT_SETTINGS,
    heist: DEFAULT_HEIST_SETTINGS,
    seed: 'stunts',
  });
  const connection = new FakeConnection();
  const r = match.join(PROTOCOL_VERSION, 'A', connection);
  if (!r.ok) throw new Error('join failed');
  const { player } = r;
  const car = match.garage.addPatrol({ x: 0, z: 0, yaw: 0, kind: 'sedan', variant: 0 });
  match.garage.board(player, car);
  let seq = 0;
  /** Drives up the ramp at `speed` and on until the car has been down again for a moment. */
  const jump = (ramp: Ramp, speed = 20) => {
    const { minX, maxX, minZ, maxZ } = ramp.rect;
    const x = (minX + maxX) / 2 - ramp.dirX * ((maxX - minX) / 2 + 3);
    const z = (minZ + maxZ) / 2 - ramp.dirZ * ((maxZ - minZ) / 2 + 3);
    Object.assign(car.state, { x, y: 0, z, vy: 0, slide: 0, steer: 0, speed });
    car.state.yaw = Math.atan2(-ramp.dirX, -ramp.dirZ);
    for (let i = 0; i < 2.5 * match.tickRate; i++) {
      match.drive(
        player,
        Array.from({ length: 3 }, () => ({
          seq: ++seq & 0xffff,
          moveX: 0,
          moveY: speed > 10 ? 127 : 0,
          yaw: 0,
          pitch: 0,
          buttons: 0,
          viewLagMs: 0,
        })),
      );
      match.step();
    }
  };
  return { match, player, car, jump, told: () => connection.jsonOf('stunt') };
}

describe('stunt jumps (47.3)', () => {
  it('pays for landing a ramp once a round, and tells how far it was', () => {
    const { jump, player, told, match } = setup();
    const ramp = ramps[0] as Ramp;
    jump(ramp);
    expect(told()).toHaveLength(1);
    expect(told()[0]).toMatchObject({ cash, done: 1, of: ramps.length });
    expect(told()[0]?.metres).toBeGreaterThanOrEqual(DEFAULT_HEIST_SETTINGS.stunts.minMetres);
    expect(player.cash).toBe(cash);
    jump(ramp);
    expect(told()[1]).toMatchObject({ cash: 0, done: 1 });
    expect(player.cash).toBe(cash);
    match.heist.stunts.reset();
    jump(ramp);
    expect(player.cash).toBe(2 * cash);
  });

  it('pays nothing for rolling off the end', () => {
    const { jump, player, told } = setup();
    jump(ramps[0] as Ramp, 9);
    expect(told()).toHaveLength(0);
    expect(player.cash).toBe(0);
  });

  it('has something extra for whoever lands them all', () => {
    const { jump, player, told } = setup();
    for (const r of ramps) jump(r);
    expect(told().at(-1)).toMatchObject({ done: ramps.length, cash: cash + allBonus });
    expect(player.cash).toBe(ramps.length * cash + allBonus);
  });
});
