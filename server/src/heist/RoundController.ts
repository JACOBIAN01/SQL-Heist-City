import type { AwardView, HeistSettings, SquadAwardView, SquadStandingView } from '@heist/shared';
import type { Player } from '../game/Player';
import type { MatchApi } from './MatchApi';
import type { RoundResult } from './HeistEvents';
import { rankPlayers, toStanding } from './Scoreboard';

export type RoundPhase = 'playing' | 'ended';

export interface RoundHooks {
  /** Every vault is open and no bag lies on the ground: nothing left to fight over. */
  allVaultsEmptied(): boolean;
  /** Put the world and every player back to the start of a round. */
  reset(): void;
  /** The round just ended: stop banking and the like. */
  onEnd(): void;
  /** Who earned what this round (asked when the round ends, and of anyone joining before the next). */
  awards(): readonly AwardView[];
  /** Squad scores, when the class plays in squads. */
  squadTable?(): readonly SquadStandingView[] | undefined;
  /** The squads' awards for the round just ended. */
  squadAwards?(): readonly SquadAwardView[] | undefined;
  /** The finished round's full result (for the class record). */
  onResult(result: RoundResult): void;
  /** Whether a player passed a question with the cheat code this round (Phase 37). */
  cheated?(player: Player): boolean;
}

const TOP = 10;

/**
 * The round: a timer, an early finish once the vaults are emptied (after a
 * short overtime to bank), a winner by banked cash, an intermission, and a
 * fresh round. It also publishes the scoreboard. All times are in ticks, so
 * it runs on the match clock and is deterministic in tests.
 */
export class RoundController {
  phase: RoundPhase = 'playing';
  private startTick: number;
  private endTick: number;
  private nextRoundTick = 0;
  private overtimeArmed = false;
  private roundNumber = 1;
  private startedAtMs = Date.now();
  private nextScoresTick = 0;

  constructor(
    private readonly match: MatchApi,
    private readonly settings: HeistSettings,
    private readonly hooks: RoundHooks,
  ) {
    this.startTick = match.tick;
    this.endTick = this.startTick + this.ticks(settings.roundMinutes * 60);
  }

  /** 1 for the first round of the match. */
  get number(): number {
    return this.roundNumber;
  }

  get over(): boolean {
    return this.phase === 'ended';
  }

  /** The teacher ends the round now (scores, awards, then the intermission). */
  endNow(): void {
    if (this.phase === 'playing') this.end();
  }

  /** The teacher starts the next round without waiting out the intermission. */
  startNow(): void {
    if (this.phase === 'ended') this.start();
  }

  /** Nobody is in this round any more: whoever comes next gets a whole one of their own. */
  startAfresh(): void {
    this.start();
  }

  /** New players may join early in a round and between rounds, so nobody joins a race already decided. */
  canJoin(): boolean {
    return (
      this.over ||
      this.match.tick - this.startTick <= this.ticks(this.settings.joinWindowMinutes * 60)
    );
  }

  /** A new player: where the round stands and the current scores. */
  onJoin(player: Player): void {
    this.match.sendJson(player, this.roundMessage());
    this.sendScores(player);
  }

  onTick(): void {
    const tick = this.match.tick;
    if (this.phase === 'playing') {
      if (!this.overtimeArmed && this.hooks.allVaultsEmptied()) {
        this.overtimeArmed = true;
        this.endTick = Math.min(this.endTick, tick + this.ticks(this.settings.overtimeSeconds));
        this.match.broadcastJson(this.roundMessage());
      }
      if (tick >= this.endTick) this.end();
    } else if (tick >= this.nextRoundTick) {
      this.start();
    }
    if (tick >= this.nextScoresTick) {
      this.nextScoresTick = tick + this.ticks(this.settings.scoreboardEverySec);
      this.publishScores();
    }
  }

  private start(): void {
    this.roundNumber++;
    this.startedAtMs = Date.now();
    this.hooks.reset();
    this.phase = 'playing';
    this.overtimeArmed = false;
    this.startTick = this.match.tick;
    this.endTick = this.startTick + this.ticks(this.settings.roundMinutes * 60);
    this.match.broadcastJson(this.roundMessage());
    this.publishScores();
  }

  private end(): void {
    this.phase = 'ended';
    this.nextRoundTick = this.match.tick + this.ticks(this.settings.intermissionSeconds);
    this.hooks.onEnd();
    this.hooks.onResult({
      number: this.roundNumber,
      startedAt: this.startedAtMs,
      endedAt: Date.now(),
      standings: rankPlayers(this.match.playerList()).map((p, i) => ({
        rank: i + 1,
        ...(p.accountId === undefined ? {} : { accountId: p.accountId }),
        name: p.name,
        banked: p.banked,
        kills: p.kills,
        deaths: p.deaths,
        ...(this.hooks.cheated?.(p) ? { cheated: true } : {}),
      })),
      awards: this.hooks.awards(),
      ...this.squadsField(),
      ...this.squadAwardsField(),
    });
    this.match.broadcastJson(this.roundMessage());
    this.publishScores();
  }

  private roundMessage() {
    if (this.phase === 'playing') {
      return {
        t: 'round' as const,
        phase: 'playing' as const,
        endsInSec: Math.max(0, Math.ceil((this.endTick - this.match.tick) / this.match.tickRate)),
      };
    }
    const ranked = rankPlayers(this.match.playerList());
    const first = ranked[0];
    return {
      t: 'round' as const,
      phase: 'ended' as const,
      nextInSec: Math.max(
        0,
        Math.ceil((this.nextRoundTick - this.match.tick) / this.match.tickRate),
      ),
      // Nobody banked anything: nobody won.
      winner: first && first.banked > 0 ? toStanding(first) : null,
      standings: ranked.slice(0, TOP).map(toStanding),
      awards: this.hooks.awards(),
      ...this.squadsField(),
      ...this.squadAwardsField(),
    };
  }

  /** The leaders to everyone, and each player their own rank when it changed. */
  private publishScores(): void {
    const ranked = rankPlayers(this.match.playerList());
    this.match.broadcastJson({
      t: 'scores',
      top: ranked.slice(0, TOP).map(toStanding),
      players: ranked.length,
      ...this.squadsField(),
    });
    ranked.forEach((p, i) => {
      if (p.rank === i + 1 && p.rankedOf === ranked.length) return;
      p.rank = i + 1;
      p.rankedOf = ranked.length;
      this.match.sendJson(p, { t: 'standing', rank: p.rank, players: ranked.length });
    });
  }

  private sendScores(player: Player): void {
    const ranked = rankPlayers(this.match.playerList());
    this.match.sendJson(player, {
      t: 'scores',
      top: ranked.slice(0, TOP).map(toStanding),
      players: ranked.length,
      ...this.squadsField(),
    });
    const rank = ranked.indexOf(player) + 1;
    if (rank > 0) {
      player.rank = rank;
      player.rankedOf = ranked.length;
      this.match.sendJson(player, { t: 'standing', rank, players: ranked.length });
    }
  }

  /** `{ squads }` when the class plays in squads, nothing otherwise. */
  private squadsField(): { squads: readonly SquadStandingView[] } | Record<string, never> {
    const squads = this.hooks.squadTable?.();
    return squads ? { squads } : {};
  }

  private squadAwardsField(): { squadAwards: readonly SquadAwardView[] } | Record<string, never> {
    const squadAwards = this.hooks.squadAwards?.();
    return squadAwards && squadAwards.length > 0 ? { squadAwards } : {};
  }

  private ticks(seconds: number): number {
    return Math.round(seconds * this.match.tickRate);
  }
}
