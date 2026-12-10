import type { AnomalyKind } from './AnomalyLog';
import type { Server } from 'node:http';
import {
  DEFAULT_MATCH_SETTINGS,
  TEST_MAP,
  type CombatSettings,
  type GameMap,
  type HeistSettings,
  type MatchSettings,
  type WorldSettings,
} from '@heist/shared';
import type { ChallengeGateway } from '../heist/ChallengeGateway';
import { GameLoop } from './GameLoop';
import type { GameAuth } from './GameAuth';
import type { ClassMatchConfig } from '../classes/ClassMatchConfig';
import { attachGameSocket, type GameSocket } from './GameSocket';
import { Match } from './Match';
import { RateMeter } from './RateMeter';

export interface GameMetrics {
  readonly players: number;
  readonly tick: number;
  /** Time `Match.step()` takes (ms), over the last ~200 ticks. */
  readonly tickMs: {
    readonly p50: number;
    readonly p95: number;
    readonly p99: number;
    readonly max: number;
  };
  readonly bytesPerSecond: number;
  readonly snapshotsPerSecond: number;
  /** Average bytes sent per player per second. */
  readonly bytesPerPlayerPerSecond: number;
  /** Anomalies (things honest clients never do) by kind, since the match started. */
  readonly anomalies: Partial<Record<AnomalyKind, number>>;
}

export interface RunningGame {
  readonly match: Match;
  metrics(): GameMetrics;
  readonly loop: GameLoop;
  stop(): Promise<void>;
}

export interface GameOptions {
  readonly heist?: HeistSettings;
  /** Read at the start and again at each new round, so admin edits to guns apply next round. */
  readonly combat?: () => CombatSettings;
  readonly challenges?: ChallengeGateway;
  /** Heist, car and sky settings, read at the start and again at each new round (admin edits apply then). */
  readonly world?: () => WorldSettings;
  /** Who may join (signed tickets). None: anyone, under any name. */
  readonly auth?: GameAuth;
  /** This match is a room for a class. */
  readonly classConfig?: ClassMatchConfig;
  /** Joins, refusals and leaves (see GameSocketOptions.log). */
  readonly log?: (message: string, meta: Record<string, unknown>) => void;
}

/** Wires one match to the HTTP server and starts ticking. Composition only, no rules. */
export function startGame(
  http: Server,
  settings: MatchSettings = DEFAULT_MATCH_SETTINGS,
  map: GameMap = TEST_MAP,
  options: GameOptions = {},
): RunningGame {
  const match = new Match({
    map,
    settings,
    ...(options.classConfig ? { classConfig: options.classConfig } : {}),
    ...(options.world ? worldDeps(options.world) : {}),
    ...(options.heist ? { heist: options.heist } : {}),
    ...(options.combat ? { combat: options.combat(), combatSource: options.combat } : {}),
    ...(options.challenges ? { challenges: options.challenges } : {}),
  });
  (map.dummies ?? [])
    .slice(0, settings.sandboxDummies)
    .forEach((spot, i) => match.addDummy(`Dummy ${i + 1}`, spot));
  const loop = new GameLoop(1000 / settings.tickRate, () => match.step());
  const socket: GameSocket = attachGameSocket(http, match, {
    ...(options.auth ? { auth: options.auth } : {}),
    ...(options.classConfig ? { classId: options.classConfig.classId } : {}),
    ...(options.log ? { log: options.log } : {}),
  });
  const bytes = new RateMeter();
  const snapshots = new RateMeter();
  const sampler = setInterval(() => {
    const now = Date.now();
    bytes.mark(match.traffic.bytes, now);
    snapshots.mark(match.traffic.snapshots, now);
  }, 1000);
  sampler.unref();
  loop.start();
  return {
    match,
    loop,
    metrics: () => ({
      players: match.humanCount,
      tick: match.tick,
      tickMs: {
        p50: loop.stats.percentile(50),
        p95: loop.stats.percentile(95),
        p99: loop.stats.percentile(99),
        max: loop.stats.max,
      },
      bytesPerSecond: bytes.perSecond,
      snapshotsPerSecond: snapshots.perSecond,
      bytesPerPlayerPerSecond: bytes.perSecond / Math.max(1, match.humanCount),
      anomalies: match.anomalies.counts(),
    }),
    async stop() {
      loop.stop();
      clearInterval(sampler);
      await socket.close();
    },
  };
}

/** The first read of the world settings, plus the source for later rounds. */
function worldDeps(world: () => WorldSettings) {
  const first = world();
  return {
    heist: first.heist,
    vehicles: first.vehicles,
    atmosphere: first.atmosphere,
    rewardIcons: first.rewardIcons,
    worldSource: world,
  };
}
