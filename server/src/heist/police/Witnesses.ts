import type { CityLayout, HeistSettings } from '@heist/shared';
import type { Player } from '../../game/Player';
import type { MatchApi } from '../MatchApi';
import { nearestVisible } from '../NpcDriver';

type Settings = HeistSettings['police'];

/** Higher than this (m) above the street nobody down there sees what happens. */
const STREET_LEVEL = 2;

interface Call {
  readonly by: Player;
  /** Who is calling; undefined for the people on the street. */
  readonly witness: Player | undefined;
  readonly at: number;
  readonly report: () => void;
}

/** Out where passers-by walk: the streets and sidewalks, not the lots, alleys and buildings inside a block. */
export function inPublic(city: CityLayout | undefined, at: { x: number; y: number; z: number }) {
  if (!city || at.y > STREET_LEVEL) return false;
  return !city.blocks.some(
    ({ inner: r }) => at.x > r.minX && at.x < r.maxX && at.z > r.minZ && at.z < r.maxZ,
  );
}

/**
 * Who saw it (44.3). A crime nobody witnessed earns nothing. An officer or a guard reports it at
 * once; anybody else has to make the call first, and a witness who is brought down before that
 * never does. Out in the street there is always somebody.
 */
export class Witnesses {
  private calls: Call[] = [];

  constructor(private readonly match: MatchApi) {}

  /** What became of it: reported already, being called in, or nobody saw. */
  see(by: Player, s: Settings, report: () => void): 'reported' | 'calling' | 'unseen' {
    const others = [...this.match.playerList()].filter(
      (p) => p !== by && p.alive && !p.isVip && (p.isGuard || !p.isDummy) && !mates(p, by),
    );
    const sees = (p: Player) => nearestVisible(this.match, p, [by], s.witnessRange) !== undefined;
    if (this.officerSees(by, s)) {
      report();
      return 'reported';
    }
    const witness = others.find((p) => !p.isGuard && sees(p));
    const street = inPublic(this.match.map.city, by.body);
    if (!witness && !street) return 'unseen';
    // The street itself cannot be silenced, so it makes the call when it can.
    const at = this.match.tick + Math.round(s.callSeconds * this.match.tickRate);
    this.calls.push({ by, witness: street ? undefined : witness, at, report });
    return 'calling';
  }

  /** Whether a guard or an officer has them in sight. */
  officerSees(by: Player, s: Settings): boolean {
    for (const p of this.match.playerList())
      if (p.isGuard && p.alive && nearestVisible(this.match, p, [by], s.witnessRange)) return true;
    return false;
  }

  onTick(): void {
    if (this.calls.length === 0) return;
    this.calls = this.calls.filter((c) => {
      if (c.witness && !c.witness.alive) return false;
      if (this.match.tick < c.at) return true;
      c.report();
      return false;
    });
  }

  /** They died, left or were arrested: whatever is being called in about them no longer matters. */
  forget(by: Player): void {
    this.calls = this.calls.filter((c) => c.by !== by);
  }
}

const mates = (a: Player, b: Player): boolean => a.squad !== 0 && a.squad === b.squad;
