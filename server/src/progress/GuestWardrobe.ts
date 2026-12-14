import { progressView, skillTree, type ProgressionSettings } from '@heist/shared';
import type { Match } from '../game/Match';
import type { Player } from '../game/Player';
import { LoadoutKeeper } from './LoadoutKeeper';
import { InMemoryLoadoutStore } from './LoadoutStore';
import { LooksTable } from './LooksTable';

/**
 * The wardrobe of a server without a student database (a laptop, a demo): everyone is a guest who
 * has earned nothing, so they choose among what is free, and it is forgotten when they leave.
 * The rules are the ones for students; only what lies behind them differs.
 */
export class GuestWardrobe {
  private readonly store = new InMemoryLoadoutStore();
  private readonly keeper: LoadoutKeeper;
  private readonly looks = new LooksTable();

  constructor(
    settings: () => ProgressionSettings,
    private readonly log: (message: string, err: unknown) => void,
  ) {
    this.keeper = new LoadoutKeeper(
      this.store,
      settings,
      async () => progressView(0, 0, settings()),
      () => skillTree(new Map(), settings()),
    );
  }

  bind(match: Match): void {
    match.onPlayerJoined((player) => this.inOrder(() => this.show(match, player)));
    match.heist.onLook = (player, { slot, id }) =>
      this.inOrder(async () => {
        await this.keeper.choose(player.id, slot, id);
        await this.show(match, player);
      });
    match.onPlayerLeft((player) => {
      this.looks.left(match, player);
      this.inOrder(() => this.store.remove(player.id));
    });
  }

  /** One thing after the other: a choice builds on the one before it. */
  private last = Promise.resolve();

  private inOrder(work: () => Promise<void>): void {
    this.last = this.last
      .then(work)
      .catch((err: unknown) => this.log('could not update a wardrobe', err));
  }

  private async show(match: Match, player: Player): Promise<void> {
    const wardrobe = await this.keeper.wardrobeOf(player.id);
    // Gone again before it was ready: nobody to dress.
    if (match.allPlayers().includes(player))
      this.looks.show(match, player, wardrobe, this.keeper.lookOf(wardrobe.choice));
  }
}
