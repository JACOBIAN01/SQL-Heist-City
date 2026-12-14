import type { LookView } from '@heist/shared';
import type { Match } from '../game/Match';
import type { Player } from '../game/Player';
import type { Wardrobe } from './LoadoutKeeper';

/**
 * How everyone in a match looks, by player id. Why apart: students with an account and guests keep
 * their wardrobes in different places, but both are shown to the others the same way.
 */
export class LooksTable {
  private readonly looks = new Map<number, LookView>();
  /** Players the table has been sent about. */
  private readonly told = new Set<number>();

  /** Tells a player what they can and do wear, and everyone else if it changed (or they are new). */
  show(match: Match, player: Player, wardrobe: Wardrobe, look: LookView): void {
    match.sendJson(player, { t: 'wardrobe', items: wardrobe.items, choice: wardrobe.choice });
    const was = JSON.stringify(this.looks.get(player.id) ?? {});
    this.looks.set(player.id, look);
    if (was === JSON.stringify(look) && this.told.has(player.id)) return;
    this.told.add(player.id);
    this.broadcast(match);
  }

  left(match: Match, player: Player): void {
    this.told.delete(player.id);
    if (this.looks.delete(player.id)) this.broadcast(match);
  }

  private broadcast(match: Match): void {
    const looks: Record<string, LookView> = {};
    for (const [id, look] of this.looks) looks[String(id)] = look;
    match.broadcastJson({ t: 'looks', looks });
  }
}
