import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CHALLENGE_SETTINGS,
  DEFAULT_COMBAT_SETTINGS,
  DEFAULT_HEIST_SETTINGS,
  DEFAULT_PROGRESSION_SETTINGS,
  DEFAULT_TUTORIAL_SETTINGS,
} from '@heist/shared';
import { openDatabase } from '../db/database';
import {
  CHALLENGE_SETTINGS_KEY,
  COMBAT_SETTINGS_KEY,
  combatFrom,
  HEIST_SETTINGS_KEY,
  PROGRESSION_SETTINGS_KEY,
  SqliteSettingsReader,
  TUTORIAL_SETTINGS_KEY,
} from './SettingsReader';

function setup() {
  const db = openDatabase({ path: ':memory:' });
  return { db, reader: new SqliteSettingsReader(db) };
}

describe('SqliteSettingsReader', () => {
  it('returns defaults on an empty database', () => {
    const { reader } = setup();
    expect(reader.challengeSettings()).toEqual(DEFAULT_CHALLENGE_SETTINGS);
    expect(reader.rewardTiers('gun:rifle')).toEqual({ min: 4, max: 4 });
    expect(reader.rewardTiers('gun:laser')).toBeUndefined();
  });

  it('applies admin overrides on top of defaults', () => {
    const { db, reader } = setup();
    db.prepare('INSERT INTO settings VALUES (?, ?)').run(
      CHALLENGE_SETTINGS_KEY,
      '{"lockoutSec": 5}',
    );
    db.prepare("INSERT INTO reward_map VALUES ('gun:rifle', 2, 3)").run();
    expect(reader.challengeSettings()).toEqual({ ...DEFAULT_CHALLENGE_SETTINGS, lockoutSec: 5 });
    expect(reader.rewardTiers('gun:rifle')).toEqual({ min: 2, max: 3 });
  });

  it('falls back to defaults when stored settings are invalid', () => {
    const { db, reader } = setup();
    db.prepare('INSERT INTO settings VALUES (?, ?)').run(
      CHALLENGE_SETTINGS_KEY,
      '{"lockoutSec": -1',
    );
    expect(reader.challengeSettings()).toEqual(DEFAULT_CHALLENGE_SETTINGS);
  });

  it('adds the people you can be to a catalogue saved before there were any', () => {
    const { db, reader } = setup();
    const ids = () => reader.progressionSettings().cosmetics.map((c) => c.id);
    const save = (cosmetics: readonly unknown[]) =>
      db
        .prepare('INSERT OR REPLACE INTO settings VALUES (?, ?)')
        .run(PROGRESSION_SETTINGS_KEY, JSON.stringify({ cosmetics }));
    const [hoodie, ...others] = DEFAULT_PROGRESSION_SETTINGS.cosmetics.filter(
      (c) => c.slot === 'person',
    );
    const coat = { id: 'outfit-coat', slot: 'outfit', name: 'Coat', color: 1 };

    save([coat]);
    expect(ids()).toEqual([hoodie?.id, ...others.map((c) => c.id), 'outfit-coat']);
    // A catalogue that names people is left as its admin made it.
    save([hoodie, coat]);
    expect(ids()).toEqual([hoodie?.id, 'outfit-coat']);
  });

  it('reads heist settings with the same override and fallback rules', () => {
    const { db, reader } = setup();
    expect(reader.heistSettings()).toEqual(DEFAULT_HEIST_SETTINGS);
    db.prepare('INSERT INTO settings VALUES (?, ?)').run(
      HEIST_SETTINGS_KEY,
      '{"locksPerVault": 5}',
    );
    expect(reader.heistSettings()).toEqual({ ...DEFAULT_HEIST_SETTINGS, locksPerVault: 5 });
    db.prepare('UPDATE settings SET value_json = ? WHERE key = ?').run(
      '{"locksPerVault": 0}',
      HEIST_SETTINGS_KEY,
    );
    expect(reader.heistSettings()).toEqual(DEFAULT_HEIST_SETTINGS);
  });
});

describe('tutorial settings', () => {
  it('let an admin change one fixed question and keep the others', () => {
    const { db, reader } = setup();
    expect(reader.tutorialSettings()).toEqual(DEFAULT_TUTORIAL_SETTINGS);
    db.prepare('INSERT INTO settings VALUES (?, ?)').run(
      TUTORIAL_SETTINGS_KEY,
      '{"questions": {"gun": "t1-light-loot"}}',
    );
    expect(reader.tutorialSettings().questions).toEqual({
      ...DEFAULT_TUTORIAL_SETTINGS.questions,
      gun: 't1-light-loot',
    });
  });
});

describe('combat settings', () => {
  it('are the defaults until an admin stores some', () => {
    expect(setup().reader.combatSettings()).toEqual(DEFAULT_COMBAT_SETTINGS);
  });

  it('retune one gun without losing the others', () => {
    const { db, reader } = setup();
    db.prepare('INSERT INTO settings VALUES (?, ?)').run(
      COMBAT_SETTINGS_KEY,
      JSON.stringify({
        headshotMultiplier: 3,
        weapons: { smg: { damage: 15, rpm: 800, range: 30, magSize: 40 } },
      }),
    );
    const combat = reader.combatSettings();
    expect(combat.headshotMultiplier).toBe(3);
    expect(combat.weapons.smg).toMatchObject({ damage: 15, magSize: 40, aimZoom: 1 });
    expect(combat.weapons.sniper).toEqual(DEFAULT_COMBAT_SETTINGS.weapons.sniper);
  });

  it('fall back to the defaults when what is stored is broken', () => {
    expect(combatFrom({ weapons: { smg: { damage: -1 } } })).toEqual(DEFAULT_COMBAT_SETTINGS);
    expect(combatFrom('nonsense')).toEqual(DEFAULT_COMBAT_SETTINGS);
  });
});
