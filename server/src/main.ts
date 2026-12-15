import { installCrashLogging, log } from './log';
import { renderPrometheus } from './net/prometheus';
import { upgradeRouterFor } from './net/UpgradeRouter';
import type { GameMetrics } from './game/startGame';
import { assertSecrets } from './config/secrets';
import { attachAssessmentSocket } from './challenges/AssessmentSocket';
import { PgAssessmentStore } from './classes/AssessmentStore';
import { attachPracticeSocket } from './challenges/PracticeSocket';
import { attachChallengeSocket } from './challenges/ChallengeSocket';
import { buildChallengeStack, type ChallengeStack } from './composition';
import { GameContent } from './content/GameContent';
import { databaseUrlFrom, openPostgres } from './pg/openPostgres';
import { DEFAULT_MATCH_SETTINGS, cityMapIdFor } from '@heist/shared';
import { PgAttemptStore } from './analytics/AttemptStore';
import { RetentionJob } from './analytics/RetentionJob';
import { AnalyticsKit } from './analytics/AnalyticsKit';
import { ClassRooms, type RoomAction } from './classes/ClassRooms';
import { PgClassResults } from './classes/ClassResults';
import { PgClassRepository } from './classes/ClassRepository';
import { PgCustomHeistRepository } from './classes/CustomHeistRepository';
import { ticketAuth } from './game/GameAuth';
import { MatchPool } from './game/MatchPool';
import { mapByName, parseMapName, type MapName } from './game/maps';
import { startGame, type RunningGame } from './game/startGame';
import { createHttpServer } from './http/httpServer';
import { attachTutorialSocket } from './tutorial/TutorialRooms';
import { sandboxSizingFromEnv } from './sql/sandboxSizing';
import { installGracefulShutdown } from './lifecycle/GracefulShutdown';

installCrashLogging();

// Entry point: reads the environment, then wires concrete dependencies.
const port = Number(process.env.PORT ?? 8080);

// PostgreSQL holds everything. The game reads its content (questions, settings, cards) into
// memory at start and again whenever the admin asks for a reload (docs/backend.md).
const databaseUrl = databaseUrlFrom(process.env);
const pg = await openPostgres(databaseUrl, 2);
const content = await GameContent.from(pg);
log.info('content loaded', { questions: content.questions.list().length });
// The learning record for the open match and the tutorial (class rooms record in their own threads).
const analytics = new AnalyticsKit(
  pg,
  () => content.settings.analyticsSettings(),
  undefined,
  () => content.settings.progressionSettings(),
  () => content.settings.storySettings(),
);
const challenges: ChallengeStack = buildChallengeStack(content, {
  logger: { warn: (message, meta) => log.warn(message, meta) },
  sandboxSizing: sandboxSizingFromEnv(process.env),
  attempts: analytics.sink,
});

// The HTTP server is created first (the game attaches to it), so metrics look the game up lazily.
// MATCH_MAP=city (default)|city:<seed>|heist|sandbox|bench. Load tests: MATCH_MAX_PLAYERS=200, MATCH_DUMMIES=0, MATCH_MAP=bench (640 m).
// Without MATCH_MAP the city is whatever the admin's city settings describe (read once: a city cannot change under a running match).
const mapName: MapName = process.env.MATCH_MAP
  ? parseMapName(process.env.MATCH_MAP)
  : (cityMapIdFor(challenges.citySettings()) as MapName);
const matchSettings = {
  ...DEFAULT_MATCH_SETTINGS,
  maxPlayers: Number(process.env.MATCH_MAX_PLAYERS ?? DEFAULT_MATCH_SETTINGS.maxPlayers),
  sandboxDummies: Number(process.env.MATCH_DUMMIES ?? DEFAULT_MATCH_SETTINGS.sandboxDummies),
};
const running: { game?: RunningGame; pool?: MatchPool } = {};
const lobby = () => {
  if (running.pool) return { matches: running.pool.list(), open: running.pool.openMatch() };
  // One in-process match on this server's own port.
  const players = running.game?.metrics().players ?? 0;
  const max = matchSettings.maxPlayers;
  const only = { id: 0, port, players, maxPlayers: max };
  return { matches: [only], open: players < max ? only : undefined };
};
// Sign-in: tickets signed with TICKET_SECRET (the same secret the account service uses). In
// production a ticket is required; in development an unsigned join with a typed name still works.
const production = process.env.NODE_ENV === 'production';
const ticketSecret = process.env.TICKET_SECRET ?? (production ? undefined : 'dev-ticket-secret');
const requireTicket = production || process.env.REQUIRE_TICKET === '1';
if (production && !ticketSecret) throw new Error('TICKET_SECRET is required in production');
assertSecrets(process.env, { required: ['TICKET_SECRET'], optional: ['INTERNAL_SECRET'] });
const auth = ticketSecret ? ticketAuth(ticketSecret, requireTicket) : undefined;
// Class rooms: one match per class, each in its own thread.
const classResults = new PgClassResults(pg);
const classPool = new MatchPool((classId, result) => {
  classResults.record(classId, result).catch((err: unknown) => {
    log.error('could not record a class round', { classId, round: result.number, err });
  });
});
/** What every match thread needs to find the database and check sign-in. */
const threadExtras = () => ({
  databaseUrl,
  ...(ticketSecret ? { ticketSecret, requireTicket } : {}),
});
const rooms = new ClassRooms({
  classes: new PgClassRepository(pg),
  pool: classPool,
  matchSettings,
  extras: threadExtras,
  city: () => challenges.citySettings(),
  heist: () => challenges.heistSettings(),
  modes: () => challenges.modesSettings(),
  customHeists: new PgCustomHeistRepository(pg),
});
const startedAt = Date.now();
const matchPorts = (): number[] => [
  ...(running.pool?.list() ?? []).map((m) => m.port),
  ...classPool.list().map((m) => m.port),
];
let clientErrors = 0;
const server = createHttpServer({
  classRooms: {
    status: (id: number) => rooms.status(id),
    handle: async (id: number, body: unknown) => rooms.handle(id, body as RoomAction),
  },
  lobby,
  metrics: () => (running.pool ? running.pool.metrics() : (running.game?.metrics() ?? {})),
  prometheus: () => {
    const matches: Record<string, GameMetrics | undefined> = {};
    if (running.game) matches.main = running.game.metrics();
    for (const [id, m] of Object.entries(running.pool?.metrics() ?? {})) matches[`match-${id}`] = m;
    for (const [id, m] of Object.entries(classPool.metrics())) matches[`class-${id}`] = m;
    return renderPrometheus({
      uptimeSeconds: (Date.now() - startedAt) / 1000,
      matches,
      sandbox: challenges.sandboxStats(),
      clientErrors,
      rssBytes: process.memoryUsage().rss,
      heapBytes: process.memoryUsage().heapUsed,
    });
  },
  protectMetrics: production,
  onClientError: (error) => {
    clientErrors++;
    log.warn('client error', { ...error });
  },
  now: Date.now,
  startedAt,
  ...(process.env.INTERNAL_SECRET ? { internalSecret: process.env.INTERNAL_SECRET } : {}),
  onReload: async () => {
    await challenges.reload();
    running.pool?.reload();
    classPool.reload();
    log.info('reloaded questions and settings');
  },
});
attachChallengeSocket(server, challenges.handler);
// Pre/post assessments of a class (Phase 16.10).
const attemptsStore = new PgAttemptStore(pg);
attachAssessmentSocket(server, challenges.handler, {
  assessments: new PgAssessmentStore(pg),
  slugOf: (id) => challenges.slugOf(id),
  answered: (account, classId, kind) => attemptsStore.assessed(account, classId, kind),
  ...(auth ? { auth } : {}),
});
// The solo drill: practise a topic with no match (Phase 16.9).
attachPracticeSocket(server, challenges.handler, {
  topics: () => challenges.practiceTopics(),
  ...(auth ? { auth } : {}),
});
// The tutorial: a private room per player, always on this port (it needs the questions).
attachTutorialSocket(
  server,
  {
    settings: () => challenges.tutorialSettings(),
    match: matchSettings,
    heist: challenges.heistSettings(),
    combat: () => challenges.combatSettings(),
    challenges: challenges.handler,
  },
  auth ? { auth } : {},
);
// Old raw events and items are pruned once a day (docs/privacy.md); profile totals stay.
new RetentionJob(
  attemptsStore,
  () => challenges.analyticsSettings(),
  Date.now,
  (m) => log.info(m),
).start(undefined, (err) => log.error('retention failed', { err }));
// MATCH_WORKERS=N runs N matches, each in its own thread on its own port (the lobby tells
// clients where); 0 (default) runs one match in this process.
const workers = Number(process.env.MATCH_WORKERS ?? 0);
if (workers > 0) {
  running.pool = new MatchPool();
  for (let i = 0; i < workers; i++) {
    const info = await running.pool.start(matchSettings, 0, mapName, {
      heist: challenges.heistSettings(),
      ...threadExtras(),
    });
    log.info('match listening', { match: info.id, port: info.port });
  }
} else {
  running.game = startGame(server, matchSettings, mapByName(mapName), {
    log: (message, meta) => log.info(message, meta),
    heist: challenges.heistSettings(),
    combat: () => challenges.combatSettings(),
    world: () => challenges.worldSettings(),
    challenges: challenges.handler,
    ...(auth ? { auth } : {}),
  });
  analytics.bind(running.game.match);
  challenges.review.bind(running.game.match);
}

upgradeRouterFor(server).allowRelay((p) => matchPorts().includes(p));
server.listen(port, () => {
  log.info('game server listening', { port });
});

// A pod being replaced gets SIGTERM: tell the players, stop the matches, then close the rest.
installGracefulShutdown(
  () => [
    { name: 'class rooms', run: () => classPool.stop() },
    { name: 'match workers', run: () => running.pool?.stop() },
    { name: 'open match', run: () => running.game?.stop() },
    {
      name: 'http',
      // Not awaited: upgraded sockets (tutorial, practice) would hold it open until exit.
      run: () => {
        server.close();
        server.closeAllConnections();
      },
    },
    { name: 'sandboxes', run: () => challenges.close() },
    { name: 'database', run: () => pg.close() },
  ],
  { log },
);
