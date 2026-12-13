import { describe, expect, it } from 'vitest';
import {
  Button,
  DEFAULT_COMBAT_SETTINGS,
  DEFAULT_MATCH_SETTINGS,
  PROTOCOL_VERSION,
  box,
  type GameMap,
  type InputCommand,
} from '@heist/shared';
import { Match } from './Match';
import type { Player } from './Player';
import { FakeConnection } from './testing';

const ring = (boxes: GameMap['boxes'] = []): GameMap => ({
  id: 'ring',
  halfSize: 100,
  boxes,
  spawns: [{ x: 50, z: 50, yaw: 0 }],
  unarmedStart: true,
});

function setup(map = ring()) {
  const match = new Match({
    map,
    settings: DEFAULT_MATCH_SETTINGS,
    combat: { ...DEFAULT_COMBAT_SETTINGS, spawnProtectionSec: 0 },
  });
  const join = (name: string, x: number, z: number) => {
    const connection = new FakeConnection();
    const r = match.join(PROTOCOL_VERSION, name, connection);
    if (!r.ok) throw new Error('join failed');
    Object.assign(r.player.body, { x, z });
    return { player: r.player, connection };
  };
  let seq = 0;
  const act = (p: Player, over: Partial<InputCommand> = {}) => {
    match.receiveInput(p.id, [
      {
        seq: ++seq,
        moveX: 0,
        moveY: 0,
        yaw: 0,
        pitch: 0,
        buttons: Button.Fire,
        viewLagMs: 0,
        ...over,
      },
    ]);
    match.step();
  };
  return { match, join, act };
}
const { melee } = DEFAULT_COMBAT_SETTINGS;

describe('punching (40.12)', () => {
  it('hurts whoever stands in front within reach, and tells everyone', () => {
    const { join, act } = setup();
    const a = join('A', 0, 0);
    const b = join('B', 0, -1.2);
    act(a.player);
    expect(b.player.hp).toBe(100 - melee.damage);
    const seen = b.connection.of('event').map((m) => m.event);
    expect(seen).toContainEqual({ e: 'punch', by: a.player.id, target: b.player.id });
  });

  it('misses people behind, out of reach, or on the other side of a wall', () => {
    const behind = setup();
    const a = behind.join('A', 0, 0);
    const b = behind.join('B', 0, 1.2);
    const far = behind.join('C', 0, -melee.reach - 0.3);
    behind.act(a.player);
    expect([b.player.hp, far.player.hp]).toEqual([100, 100]);

    const walled = setup(ring([box('wall', 0, -0.7, 4, 3, 0.1)]));
    const c = walled.join('A', 0, 0);
    const d = walled.join('B', 0, -1.4);
    walled.act(c.player);
    expect(d.player.hp).toBe(100);
  });

  it('cannot be thrown faster than the cooldown', () => {
    const { match, join, act } = setup();
    const a = join('A', 0, 0);
    const b = join('B', 0, -1.2);
    for (let i = 0; i < 3; i++) act(a.player);
    expect(b.player.hp).toBe(100 - melee.damage);
    void match;
  });

  it('knocks the other person down when thrown at a run, and they cannot fight back until up', () => {
    const { join, act } = setup();
    const a = join('A', 0, 0);
    const b = join('B', 0, -1.4);
    a.player.body.vz = -7;
    act(a.player, { moveY: 127, buttons: Button.Fire | Button.Sprint });
    expect(b.player.body.down).toBeGreaterThan(0);
    const hp = a.player.hp;
    act(b.player, { yaw: Math.PI });
    expect(a.player.hp).toBe(hp);
  });
});
