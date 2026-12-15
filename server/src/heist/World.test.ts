import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ATMOSPHERE_SETTINGS,
  DEFAULT_MATCH_SETTINGS,
  DEFAULT_REWARD_ICONS,
  DEFAULT_VEHICLE_SETTINGS,
  HEIST_MAP,
  PROTOCOL_VERSION,
} from '@heist/shared';
import { Match } from '../game/Match';
import { FakeConnection } from '../game/testing';

describe('the world numbers a client needs', () => {
  it('are sent to a new player: cars, sky and reward icons', () => {
    const match = new Match({ map: HEIST_MAP, settings: DEFAULT_MATCH_SETTINGS });
    const connection = new FakeConnection();
    if (!match.join(PROTOCOL_VERSION, 'Ana', connection).ok) throw new Error('join failed');
    expect(connection.jsonOf('world').at(-1)).toMatchObject({
      vehicles: DEFAULT_VEHICLE_SETTINGS,
      atmosphere: DEFAULT_ATMOSPHERE_SETTINGS,
      rewardIcons: DEFAULT_REWARD_ICONS,
    });
  });
});
