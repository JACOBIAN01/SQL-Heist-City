# Operations (Phase 20)

How to run SQL Heist City in staging and production: backups, restore, logs, metrics, alerts, releases. What needs your accounts (cloud, domain, alert address) is listed in `docs/inputs-needed.md` #10; everything here works locally first.

## Backups and the restore drill (20.3)
PostgreSQL is the system of record (questions, accounts, classes, attempts, profiles). The game server's SQLite snapshot is rebuilt from it at start, so it needs no backup.

**What to ask of the managed PostgreSQL** (any provider): automatic daily backups kept at least 14 days, point-in-time recovery if offered, encryption at rest, a private network or allow-list (no public database), and `sslmode=require` in `DATABASE_URL`.

**Our own dump, as a second copy** (`server/src/tools/pgBackup.ts`):

```
DATABASE_URL=… npm run backup:pg -w @heist/server -- backup --out /backups --keep 14
DATABASE_URL=… npm run backup:pg -w @heist/server -- drill  --out /backups
```
`backup` writes `heist-<time>.dump` (compressed `pg_dump`) and keeps the newest 14. `drill` takes a backup, restores it into a scratch database next to the source, compares every table's row count with the source, drops the scratch database, and exits 1 on any difference. Passwords reach `pg_dump` and `pg_restore` through the environment, never the command line. Schedule `backup` nightly (cron or the host's scheduler) and copy the files off the machine; run `drill` after every migration batch and once a month.

**Restoring for real** (a bad deploy, deleted data, a lost database):
1. Stop the admin and game server (so nothing writes).
2. Make an empty database: `createdb heist_restored`.
3. `pg_restore --no-owner --exit-on-error --dbname heist_restored heist-<time>.dump`
4. Check it: `psql heist_restored -c 'select count(*) from questions'` and the same for `players`, `attempt_items`.
5. Point `DATABASE_URL` at it (or rename databases), start the admin first (it runs migrations), then the game server, then `POST /internal/reload` on the game server.
6. Tell teachers what time the data is from: anything after the backup is gone.

**Drill record**
| Date | Where | Result |
|---|---|---|
| 2026-10-17 | local PostgreSQL 18 (`npm run pg:dev`) | 11 tables restored, 0 mismatches. Tests also check a restore that does not match is reported |
| — | managed PostgreSQL | **not yet**: needs the production database (inputs-needed #10) |

## Staging (20.2)
Staging is the production setup with test data only: the `staging` overlay in the `heist-staging`
namespace (in-cluster PostgreSQL, nightly backup, TLS), with its own secrets. Every merge to `main`
publishes the images and deploys them there (`.github/workflows/ci.yml` → `deploy.yml`). It switches
on when the `staging` GitHub environment has `KUBE_CONFIG` and `SITE_HOST` (docs/deployment.md,
"Kubernetes"); until then the deploy job reports a skip.

## Releases and rollback (20.7, 38)
- **Release:** `git tag v1.2.0 && git push origin v1.2.0`. CI verifies, publishes `1.2.0`, and the
  production deploy waits for approval in the `production` environment.
- **Automatic rollback:** `deploy/k8s/deploy.sh` waits for every rollout; if one fails it prints the
  events and logs, undoes all three deployments and fails the run. Rehearsed on minikube
  (2026-12-10): a tag that could not be pulled went back to the previous images by itself and the
  lobby answered again a few seconds later.
- **Manual rollback:** Actions → Deploy → Run workflow with the previous tag, or
  `kubectl -n heist rollout undo deploy/heist-game deploy/heist-admin deploy/heist-web`.
- **Restarts:** `kubectl -n heist rollout restart deploy/heist-game` (players are told the server is
  restarting and rejoin).

The game server is a single pod replaced with `Recreate`, so any game release (or a node drain) ends
the running matches: release outside class time. The admin and web roll without downtime.

**Checklist for a release**: `npm run ci` green on the commit · nightly fuzz green · the migration
list reviewed (migrations only add; a rollback does not undo them, so the previous images must run on
the new schema) · a fresh backup and a drill within the month · release to staging, play a round with
bots (`BOT_TICKET_SECRET=… npm run bot -w @heist/server -- 20 wss://<staging-host>/ws/game`), then
production · watch tick p99 and errors for 15 minutes.

## Kubernetes: backups and restore (20.3, 38)
The `backup` component runs `pg_dump` every night at 02:30 Singapore time into the `heist-backups`
volume, keeps the last 14 and checks each with `pg_restore --list`. Run one now:
`kubectl -n heist create job --from=cronjob/heist-backup heist-backup-now`. The volume is in the
cluster, so also copy the dumps off it (or use a managed database's backups):
`kubectl -n heist cp <a-backup-pod>:/backups ./backups`.

Restore into the in-cluster database (stop the services first so nothing writes meanwhile):
```
kubectl -n heist scale deploy/heist-game deploy/heist-admin --replicas=0
kubectl -n heist cp heist-2026….dump heist-postgres-0:/tmp/restore.dump
kubectl -n heist exec heist-postgres-0 -- pg_restore --clean --if-exists --no-owner -U heist -d heist /tmp/restore.dump
kubectl -n heist scale deploy/heist-game --replicas=1 && kubectl -n heist scale deploy/heist-admin --replicas=2
```
The restore drill (`npm run backup:pg -w @heist/server -- drill`, below) works against any database
your machine can reach, e.g. through `kubectl -n heist port-forward svc/heist-postgres 5432`.

## Logs, metrics, dashboards and alerts (20.4)
**Logs.** Both services write one JSON object per line (`server/src/log.ts`): `time`, `level`, `service` (`game` or `admin`), `msg`, plus fields. `LOG_LEVEL` (debug, info, warn, error; default info) sets the floor. Keys that look like secrets (`secret`, `password`, `token`, `ticket`, `cookie`, `authorization`, `api_key`) and `reference_sql` are replaced with `[redacted]` before writing; errors are written as name, message and a short stack; a crash (uncaught exception, unhandled rejection) is logged before the process exits. Point the host's log collector (the provider's, Loki, or `docker logs`) at stdout and search by field, for example `msg="anomaly"` grouped by `player`.

**Metrics.** `GET /metrics` (JSON) and `GET /metrics/prometheus` (Prometheus text) on the game server: players, tick time p50/p95/p99/max per match (open play and each class room), bytes per player, anomalies by kind, grader queue, busy processes, wait times, timeouts, memory. In production (`NODE_ENV=production`) they need the internal secret (`x-internal-secret` or `Authorization: Bearer …`); `/health` stays open for load balancers.

**Dashboards and alerts.** `docker compose --profile monitoring up -d` adds Prometheus (:9090) and Grafana (:3000, dashboard "SQL Heist City", eight panels) using `deploy/monitoring/`. Rules in `alerts.yml`:

| Alert | When | Severity |
|---|---|---|
| GameServerDown | the game server cannot be scraped for 1 min | critical |
| TickTooSlow | tick p99 over 15 ms for 2 min, per match | critical |
| GraderBacklog | more than 20 jobs waiting, or wait p95 over 2 s, for 2 min | warning |
| GraderTimeouts | over 50 time-limit stops in 10 min | warning |
| CheatAnomalies | over 100 anomalies in 10 min in one match | warning |
| MemoryHigh | over 1.5 GB for 5 min | warning |

Each carries an `action` note saying where to look. Send them to your address with Alertmanager (a receiver for email or chat; inputs-needed #10). **Tested**: `promtool test rules deploy/monitoring/alerts.test.yml` proves each alert fires on bad data and stays quiet on good; and on the live compose stack stopping the game server made `GameServerDown` fire about 70 seconds later. A test checks every metric the rules and the dashboard use exists in the server's output.

## Client error reporting (20.5)
Every page the game opens (menu, game, practice, assessment) installs an `ErrorReporter` (`client/src/errors/ErrorReporter.ts`, from `entry.ts`) that listens for uncaught errors and unhandled promise rejections and sends each to `POST /client-error` on the game server. A report is the message, a short stack, the page path and the browser name; **never a name, account, ticket or query string** (URLs lose their `?…`, and `ticket=`/`token=`/`code=` values are replaced). The same error is sent once, at most 5 per page load, at least a second apart; failures to send are ignored.

The server accepts it only from the game's own pages (`GAME_ORIGINS`), checks it against a schema (messages up to 500 characters, 4 KB body), limits each address (`clientErrorsPerIp`, default burst 30 and 60 a minute), writes it as `msg="client error"` at warn level and counts it (`heist_client_errors`). Search the logs for `msg="client error"` and group by `message` to see what is breaking for students; compare the stack's line numbers with the build. Verified live: a report with the game page's origin answered 204 and appeared in the container's log; one from another origin got 403.

## "A student can't get in"
The game server logs every join at info level: `msg="player joined"` (player key, account id when signed in, class, how long the socket waited for the join, players now), `msg="player left"` (with the close code) and `msg="game join refused"` (code and reason: 4001 full, 4003 round under way, 4005 sign-in or wrong room's ticket). A socket that sends no join within 20 s logs `msg="game socket closed without a join"` and is closed with 4009. That is usually a slow laptop still building the city: the page reconnects with a fresh ticket (up to 3 times), so one such line followed by `player joined` for the same class is normal. Logs carry the player key and account id, never the student's name: look the account up in the admin.

## TLS, the domain and the CDN (20.6)
On Kubernetes, TLS ends at the ingress with a Let's Encrypt certificate from cert-manager (docs/deployment.md, "Cluster setup"); the services send their own security headers. The Caddy setup below is for `docker compose --profile tls`.

**Shape.** Two public names, both served by one Caddy (`deploy/Caddyfile`), the only thing open to the internet (ports 80 and 443): `SITE` (say `heist.school.org`) for students and `ADMIN_SITE` (`admin.heist.school.org`) for teachers. Caddy gets and renews Let's Encrypt certificates by itself, redirects http to https and adds HSTS and the usual security headers. On `SITE` it routes `/ws/*`, `/at/*`, `/lobby`, `/class/*` and `/client-error` to the game server, `/auth/*` to the account service, and everything else to the game page; `/metrics` is not routed. On `ADMIN_SITE` everything goes to the admin.

**The browser side.** A page on https talks https and wss to its own host (`client/src/net/serverAddress.ts`), so nothing needs a port or a `?server=`. A match on a worker thread has a port of its own, which the proxy cannot expose, so the game server relays `wss://SITE/at/<port>/ws/game` to it (only ports of real matches; the origin and connection limits apply first and the student's address is passed on). Set `GAME_ORIGINS=https://SITE` and `TRUST_PROXY=1` (both are in `deploy/compose.staging.yaml`).

**Domain.** Point both names at the machine (A/AAAA records), open 80 and 443, set `SITE`, `ADMIN_SITE`, `ACME_EMAIL` in `.env`, add `https://SITE` (and the callback on `ADMIN_SITE`/`SITE` for `/auth/google/callback`) to the Google OAuth client.

**CDN.** The game page is static and its files under `/assets/` carry content hashes, so a CDN can hold them for good. In front of `SITE` (Cloudflare, CloudFront, Fastly…): cache `/assets/*` only (the origin already sends `Cache-Control: public, max-age=31536000, immutable`); do not cache anything else, in particular `/lobby`, `/class/*`, `/auth/*` and `/` (the page itself is `no-cache`, so a release shows at once); allow WebSockets; forward the `Origin` header; and put the CDN's address ranges in `TRUSTED_PROXIES` so the students' own addresses reach the limits. The admin name should skip the CDN or be protected by it. `?server=https://game.example.org` lets a page served from elsewhere (a school's own host) point at the game.

**Verified locally** with `docker compose --profile tls up -d` (Caddy's own certificates, `https://localhost:8443`): the page loads over https with the security headers; the lobby answers; 20 bots joined over wss through the relay to a worker match; a port that is not a match, a path other than the game sockets, and another origin are refused; `/metrics` is not reachable; the admin site answers on its own name. **Not yet possible without you**: a public domain, certificates for it, and the CDN account (inputs-needed #10), so "the game loads over HTTPS from the CDN" is open.

## Personal data in logs (21.5)
The logger masks emails, bearer tokens and JWTs in any text, and hides values under keys such as `ticket`, `password` or `cookie`; browser error reports are scrubbed again on the server. To check real output, run the stack, use it, and scan what it wrote:

```
docker compose logs --no-log-prefix | node scripts/scan-logs.mjs
```
The scan fails on email addresses, tokens, tickets in URLs, Google account ids, session cookies and public IP addresses, and never prints the value it found. **Audit done** (2026-10-17): staff and student sign-in, wrong passwords, the age gate, joining a class, tickets, an export, malformed requests, a foreign-origin request and a browser report containing an email and a ticket produced 52 log lines across the three containers, none with personal data. It found one real gap on the way (the server logged a browser's report as received), now closed. Run it again after changing what is logged, and ask the host to keep logs 30 days or less.

