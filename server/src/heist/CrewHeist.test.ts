import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMBAT_SETTINGS,
  DEFAULT_HEIST_SETTINGS,
  DEFAULT_MATCH_SETTINGS,
  PROTOCOL_VERSION,
  classInputSchema,
  mapById,
  type ClassRecord,
  type GameMap,
} from '@heist/shared';
import { classMatchConfig } from '../classes/ClassMatchConfig';
import type { Player } from '../game/Player';
import { Match } from '../game/Match';
import { FakeConnection } from '../game/testing';

const city = mapById('city') as GameMap;
const klass: ClassRecord = {
  ...classInputSchema.parse({ name: '9B', playerCap: 60, squadMode: 'teacher', squadSize: 4 }),
  id: 1,
  code: 'ABCDEF',
  ownerUserId: null,
  locked: false,
  archived: false,
  archivedAt: null,
  consent: null,
  createdAt: '',
  updatedAt: '',
};

function setup() {
  const match = new Match({
    map: city,
    settings: { ...DEFAULT_MATCH_SETTINGS, maxPlayers: 60, sandboxDummies: 0 },
    combat: DEFAULT_COMBAT_SETTINGS,
    heist: {
      ...DEFAULT_HEIST_SETTINGS,
      guards: { ...DEFAULT_HEIST_SETTINGS.guards, perBankTier: {} },
      police: { ...DEFAULT_HEIST_SETTINGS.police, enabled: false },
    },
    classConfig: classMatchConfig(klass, [], { 1: 1, 2: 1 }),
    seed: 'crew-test',
  });
  const join = (accountId: number) => {
    const connection = new FakeConnection();
    const r = match.join(PROTOCOL_VERSION, `P${accountId}`, connection, accountId);
    if (!r.ok) throw new Error('join failed');
    return { player: r.player, connection };
  };
  const hacker = join(1);
  const driver = join(2);
  const vault = [...match.heist.vaults.all()][0];
  const loot = vault?.spec.loot[0];
  if (!vault || !loot) throw new Error('no vault');
  const { events } = match.heist;
  const crack = () =>
    events.publish({ type: 'lock_opened', vault, lock: 1, player: hacker.player, quiet: true });
  const grab = (amount: number) =>
    events.publish({ type: 'bag_taken', player: hacker.player, amount, x: loot.x, z: loot.z });
  const bank = (amount: number) =>
    events.publish({ type: 'banked', player: hacker.player, amount });
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * match.tickRate; i++) match.step();
  };
  const told = (who: { connection: FakeConnection }) => who.connection.jsonOf('crew').at(-1);
  const park = (player: Player) => {
    const at = told({ connection: driver.connection })?.at ?? { x: 0, z: 0 };
    const car = match.garage.addPatrol({ ...at, yaw: 0, kind: 'sedan', variant: 0 });
    match.garage.board(player, car);
    return car;
  };
  return { match, hacker, driver, crack, grab, bank, run, told, park };
}

describe('a squad heist (46.3)', () => {
  it('tells everybody the plan, and when a car waits at the door', () => {
    const s = setup();
    s.run(1);
    expect(s.told(s.driver)).toBeUndefined();
    s.match.heist.squads.pickRole(s.hacker.player, 'hacker');
    s.crack();
    s.run(1);
    expect(s.told(s.driver)).toMatchObject({ stage: 'inside', car: false, missing: 'driver' });
    s.match.heist.squads.pickRole(s.driver.player, 'driver');
    s.park(s.driver.player);
    s.run(1);
    expect(s.told(s.hacker)).toMatchObject({ car: true });
    expect(s.told(s.hacker)).not.toHaveProperty('missing');
    s.grab(4_000);
    s.run(1);
    expect(s.told(s.driver)).toMatchObject({ stage: 'pickup' });
  });

  it('pays whoever drove the crew home, on top of the take', () => {
    const s = setup();
    s.crack();
    s.run(1);
    const car = s.park(s.driver.player);
    s.grab(4_000);
    s.match.garage.board(s.hacker.player, car);
    s.run(1);
    expect(s.told(s.hacker)).toMatchObject({ stage: 'away' });
    s.match.garage.stepOut(s.hacker.player);
    s.bank(4_000);
    expect(s.driver.player.banked).toBe(600);
    expect(s.driver.connection.jsonOf('crew_cut')).toEqual([
      { t: 'crew_cut', amount: 600, from: 'P1' },
    ]);
    expect(s.told(s.hacker)).toMatchObject({ stage: 'done' });
  });

  it('pays nobody when the take came home on foot', () => {
    const s = setup();
    s.crack();
    s.run(1);
    s.grab(4_000);
    s.run(1);
    s.bank(4_000);
    expect(s.driver.player.banked).toBe(0);
  });
});
