import { log } from '../log';
import { createServer } from 'node:http';
import { parentPort, workerData } from 'node:worker_threads';
import type { HeistSettings, MatchSettings } from '@heist/shared';
import { AnalyticsKit } from '../analytics/AnalyticsKit';
import { buildChallengeStack } from '../composition';
import { GameContent } from '../content/GameContent';
import { sandboxSizingFromEnv } from '../sql/sandboxSizing';
import { PgDatabase } from '../pg/PgDatabase';
import { mapByName, type MapName } from './maps';
import type { ClassMatchConfig } from '../classes/ClassMatchConfig';
import type { RoundResult } from '../heist/HeistEvents';
import type { ClassCommand } from './MatchPool';
import type { Match } from './Match';
import { ticketAuth } from './GameAuth';
import { startGame } from './startGame';

/** What the pool hands each worker at startup. */
export interface MatchWorkerData {
  readonly matchId: number;
  /** TCP port to listen on; 0 picks a free one (it is reported back). */
  readonly port: number;
  readonly settings: MatchSettings;
  /** Which map to load (default: the sandbox yard). */
  readonly map?: MapName;
  readonly heist?: HeistSettings;
  /** Sign-in: tickets signed with this secret (set by the pool; workers cannot be handed objects). */
  readonly ticketSecret?: string;
  readonly requireTicket?: boolean;
  readonly classConfig?: ClassMatchConfig;
  /** PostgreSQL: questions to serve and the learning record. Without it (tests) the match has neither. */
  readonly databaseUrl?: string;
}

/** Messages worker → pool. */
export type MatchWorkerMessage =
  | { readonly type: 'ready'; readonly port: number }
  | {
      readonly type: 'metrics';
      readonly metrics: ReturnType<ReturnType<typeof startGame>['metrics']>;
    }
  /** A class room's round finished. */
  | { readonly type: 'round_result'; readonly classId: number; readonly result: RoundResult };

/**
 * One match, one thread: this file is the thread's entry point. It owns its own
 * HTTP + WebSocket listener, so a client connects straight to it and the match's
 * 20 Hz loop never competes with other matches (or the main process) for the
 * same event loop. The main process only keeps a lobby listing.
 */
const data = workerData as MatchWorkerData;
const http = createServer();
// Each thread reads its own copy of the content and has its own challenge stack: a match then
// never waits on another thread to ask or grade a question.
const pg = data.databaseUrl ? PgDatabase.open({ url: data.databaseUrl, max: 2 }) : undefined;
const content = pg ? await GameContent.from(pg) : undefined;
// The learning record: every attempt is saved and each student's profile kept live (Phase 15).
const analytics =
  pg && content
    ? new AnalyticsKit(
        pg,
        () => content.settings.analyticsSettings(),
        undefined,
        () => content.settings.progressionSettings(),
        () => content.settings.storySettings(),
      )
    : undefined;
const stack = content
  ? buildChallengeStack(content, {
      logger: { warn: (message, meta) => log.warn(message, meta) },
      // Worker threads see the parent's environment, so every class room gets the same cap.
      sandboxSizing: sandboxSizingFromEnv(process.env),
      ...(analytics ? { attempts: analytics.sink } : {}),
    })
  : undefined;
const heist = data.heist ?? stack?.heistSettings();
const game = startGame(http, data.settings, mapByName(data.map), {
  log: (message, meta) => log.info(message, meta),
  ...(heist ? { heist } : {}),
  ...(data.classConfig ? { classConfig: data.classConfig } : {}),
  ...(data.ticketSecret
    ? { auth: ticketAuth(data.ticketSecret, data.requireTicket ?? false) }
    : {}),
  ...(stack
    ? {
        combat: () => stack.combatSettings(),
        world: () => stack.worldSettings(),
        challenges: stack.handler,
      }
    : {}),
});

analytics?.bind(game.match);
stack?.review.bind(game.match);
if (data.classConfig) {
  const classId = data.classConfig.classId;
  game.match.heist.events.subscribe((event) => {
    if (event.type === 'round_end')
      parentPort?.postMessage({
        type: 'round_result',
        classId,
        result: event.result,
      } satisfies MatchWorkerMessage);
  });
}

http.listen(data.port, () => {
  const address = http.address();
  const port = typeof address === 'object' && address ? address.port : data.port;
  parentPort?.postMessage({ type: 'ready', port } satisfies MatchWorkerMessage);
});

const report = setInterval(() => {
  parentPort?.postMessage({
    type: 'metrics',
    metrics: game.metrics(),
  } satisfies MatchWorkerMessage);
}, 1000);

parentPort?.on('message', (message: { type: string } | ClassCommand) => {
  if (message.type === 'reload') {
    stack?.reload().catch((err: unknown) => log.error('could not reload the content', { err }));
    return;
  }
  if (applyClassCommand(game.match, message as ClassCommand)) return;
  if (message.type !== 'stop') return;
  clearInterval(report);
  void game
    .stop()
    .then(() => analytics?.flush())
    .then(() => stack?.close())
    .then(() => {
      http.close();
      process.exit(0);
    });
});

/** Teacher commands for a class room; false when the message is not one. */
function applyClassCommand(match: Match, command: ClassCommand): boolean {
  switch (command.type) {
    case 'class_config':
      match.applyClassConfig(command.config);
      return true;
    case 'end_round':
      match.heist.endRound();
      return true;
    case 'next_round':
      match.heist.startNextRound();
      return true;
    case 'kick': {
      const id = match.playerIdOfAccount(command.accountId);
      if (id !== undefined) match.kick(id);
      return true;
    }
    case 'rename':
      match.renameByAccount(command.accountId, command.name);
      return true;
    default:
      return false;
  }
}
