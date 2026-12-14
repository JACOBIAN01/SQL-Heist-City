import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_MATCH_SETTINGS,
  DEFAULT_PROGRESSION_SETTINGS,
  PROTOCOL_VERSION,
  TEST_MAP,
  type LooksMessage,
  type WardrobeMessage,
} from '@heist/shared';
import { Match } from '../game/Match';
import { FakeConnection } from '../game/testing';
import { GuestWardrobe } from './GuestWardrobe';

function setup() {
  const match = new Match({ map: TEST_MAP, settings: DEFAULT_MATCH_SETTINGS });
  const log = vi.fn();
  new GuestWardrobe(() => DEFAULT_PROGRESSION_SETTINGS, log).bind(match);
  const join = (name: string) => {
    const connection = new FakeConnection();
    const result = match.join(PROTOCOL_VERSION, name, connection);
    if (!result.ok) throw new Error('no seat');
    return { player: result.player, connection };
  };
  return { match, join, log };
}
type Told = { wardrobe: WardrobeMessage; looks: LooksMessage };
const last = <T extends keyof Told>(to: FakeConnection, t: T): Told[T] | undefined =>
  to
    .of('json')
    .map((m) => JSON.parse(m.text) as Told[T])
    .filter((m) => m.t === t)
    .at(-1);
/** Everything already asked for is answered. */
const answered = () => new Promise((r) => setTimeout(r, 10));

describe('the wardrobe of a server without accounts', () => {
  it('lets a guest be anybody, and shows it to the others', async () => {
    const { match, join, log } = setup();
    const [a, b] = [join('Ana'), join('Ben')];
    await answered();
    expect(last(a.connection, 'wardrobe')?.choice).toEqual({});
    // Two changes at once: neither may undo the other.
    match.heist.onLook?.(a.player, { t: 'set_look', slot: 'person', id: 'person-leather' });
    match.heist.onLook?.(a.player, { t: 'set_look', slot: 'outfit', id: 'outfit-street' });
    await answered();
    expect(last(a.connection, 'wardrobe')?.choice).toEqual({
      person: 'person-leather',
      outfit: 'outfit-street',
    });
    expect(last(b.connection, 'looks')?.looks[String(a.player.id)]).toEqual({
      person: 'leather',
      outfit: 0x7f8c8d,
    });
    expect(log).not.toHaveBeenCalled();
  });

  it('gives nothing that has to be earned', async () => {
    const { match, join } = setup();
    const { player, connection } = join('Ana');
    match.heist.onLook?.(player, { t: 'set_look', slot: 'outfit', id: 'outfit-gold' });
    match.heist.onLook?.(player, { t: 'set_look', slot: 'person', id: 'outfit-street' });
    await answered();
    expect(last(connection, 'wardrobe')?.choice).toEqual({});
  });

  it('tells a newcomer how everyone looks, and forgets who has left', async () => {
    const { match, join } = setup();
    const a = join('Ana');
    match.heist.onLook?.(a.player, { t: 'set_look', slot: 'person', id: 'person-denim' });
    await answered();
    const b = join('Ben');
    await answered();
    expect(last(b.connection, 'looks')?.looks).toMatchObject({
      [a.player.id]: { person: 'denim' },
    });
    match.leave(a.player.id);
    await answered();
    expect(last(b.connection, 'looks')?.looks).not.toHaveProperty(String(a.player.id));
  });
});
