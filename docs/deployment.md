# Deployment

Production runs on **Kubernetes from one image in GitHub Container Registry (GHCR)** (Phase 38). CI
builds the image, publishes it, and deploys it; a cluster only ever runs what CI built.

## Environments
- **dev:** `npm run dev:*` (server :8080, admin :8081, client :5173); PostgreSQL from `scripts/pg-dev.mjs` (port 54329), started by `dev:server` and `dev:admin`. `docker compose up --build` runs the same image with PostgreSQL on one machine.
- **local cluster:** `deploy/k8s/local-up.sh`, the Kubernetes manifests on minikube with the image built locally.
- **staging:** namespace `heist-staging`; every merge to `main` deploys there.
- **production:** namespace `heist`; a release tag `v1.2.3` deploys there after approval.

## The image (GHCR)
**`ghcr.io/jacobian01/sql-heist-city`**, published for **linux/amd64 and linux/arm64**, holds the
whole game. Its first argument says which part a container is (`scripts/container-entrypoint.sh`):

| Argument | What | Port in Kubernetes |
|---|---|---|
| `server` | game server (matches, class rooms, grading) | 8080 |
| `admin` | admin API and UI, student sign-in | 8081 (`PORT=8081`) |
| `web` | the game page's files (Node; was nginx) | 8080 |
| `seed` | imports `content/` into the database, then exits | - |
| `health` | exits 0 if this container's service answers `/health` (the image's `HEALTHCHECK`) | - |
| *(none)* or `all` | everything in one container on one port (below) | - |

Every part listens on `PORT` (8080 unless set) and runs as user 1000. Any other first argument runs
as a command, e.g. the admin's account tool: `docker run --rm -e DATABASE_URL=…
ghcr.io/jacobian01/sql-heist-city:main node --import tsx admin/src/cli/createUser.ts --email … --password
… --role teacher` (the first admin comes from `ADMIN_EMAIL`/`ADMIN_PASSWORD` instead).

Tags: `sha-<commit>` for every build of `main` (deploys use these: immutable), `main` (latest build of
main), and on a release tag `1.2.3`, `1.2` and `latest`. The image has build provenance and an SBOM.
It holds production packages only, runs `node --import tsx` under `tini`, and writes only to `/tmp`
(and `/data` in the one-container mode), so it runs with a read-only root filesystem.
Before anything is published CI starts it that way as each of `server`, `admin` and `web`
(`scripts/smoke-image.sh`): health check, the image's own `HEALTHCHECK` command, user, a clean exit on
SIGTERM, and for `web` the page and a compressed script.

**The web part.** `server/src/web/StaticSite.ts` serves `client/dist` the way nginx did: hashed
`/assets/` cached for a year (`immutable`), every page `no-cache`, any other path gets `index.html`
(except a missing asset, which is a 404), `/healthz` and `/health` for probes, the security headers on
every response, ETags and 304s. The image build writes brotli and gzip copies of the page's files
(`server/src/tools/precompressCli.ts`; 4.1 MB → 1.1 MB as brotli), and the web part sends the best
copy a browser takes, so it never compresses per request. It reads the folder once at start: only
those files can ever be sent.

### One container (no argument)
For a platform that runs one image on one port and takes no settings, database or ingress (a "deploy
an app" form): give it the image and **container port 8080**, and serve it over **https** (the page
talks to its own address only on https; on plain http it looks for the dev ports). Started with no
argument (`server/src/allInOne/main.ts`) the image:

- keeps everything in `DATA_DIR` (`/data`): its own PostgreSQL in `/data/pg` (made on the first
  start, run as a child of the container's main process, reached only through a socket in `/tmp`,
  stopped last on SIGTERM; with `DATABASE_URL` set it uses that database instead) and
  `secrets.json`, the ticket, cookie and internal secrets it generates on the first start (any of
  them set in the environment wins). **Without a persistent disk at `/data` a restart starts an empty game:**
  accounts, progress, classes and the Google client are gone, and a new first admin is made;
- imports `content/` (existing questions are kept), then starts the game server and the admin on
  loopback ports 18080/18081, and on `PORT` serves the game page itself and passes `/ws`, `/at`,
  `/class`, `/lobby`, `/client-error` to the game server and `/auth`, `/api`, `/admin` to the admin,
  as the ingress would, keeping the Host and adding `X-Forwarded-For`/`-Proto` (always https on a public name, since some
  platforms end https at a CDN and pass requests on as http). `/health` answers
  200 once both parts do. If either part stops, the container stops so the platform restarts it;
- on a start that finds no staff account, creates the first admin, **`admin@heist.local`** with a
  generated password printed once in the container log under "First admin account" (or
  `ADMIN_EMAIL`/`ADMIN_PASSWORD` if set). Sign in at `https://<address>/admin`, add your own admin on
  Users, and paste the Google OAuth client on **Settings → Google sign-in for students**, which shows
  the redirect URI to register in Google (`https://<address>/auth/google/callback`). Until then
  students cannot sign in;
- **without a log to read** (or settings to give), carries the admin's password hash in the image
  instead: run `npm run admin:password` (optionally `-- <email>`), which asks for a password on your
  computer and writes only the email and a scrypt hash to `server/src/allInOne/first-admin.json`;
  commit it and deploy the new image. The repository and image are public, so the password must be
  long (16 characters at least, enforced) and used nowhere else. Each new hash is applied once, also
  to an existing account, so running the command again resets a lost password, and a password changed
  on Users survives restarts. `ADMIN_PASSWORD` in the environment wins over the file;
- accepts its own address as the game page (`GAME_ORIGINS=self`), so it needs no host name.

One container is one game server and one PostgreSQL: fine for a school's classes (docs Sizing), not for
replicas. CI smoke-tests this mode too (`scripts/smoke-image.sh all`).

The pipeline (`.github/workflows/ci.yml`): **verify** (format, lint, types, tests, content, build,
browser tests, audit, manifests render) → **images** (amd64 smoke test of every part, then the
multi-arch publish) → **deploy** (`deploy.yml`). Pull requests build and smoke-test without publishing.

**Pulling.** The package is public, like the repository (checked 2026-12-11: a cluster with no
credentials pulled it), so clusters need no pull secret. If it is ever made private, set
`GHCR_PULL_TOKEN` (a token with only `read:packages`) in the GitHub environment and the deploy
creates `ghcr-pull`, which every pod uses. The three packages of the first publishes
(`sql-heist-city/server`, `/admin`, `/client`) are no longer used or updated; delete them in their
package settings (GitHub → your profile → Packages) when nothing runs them.

## Kubernetes
Everything is in `deploy/k8s` (Kustomize; `kubectl` ≥ 1.27, no Helm):

```
base/          game (1 pod), admin (2), web (2), Services, Ingress, PDBs, NetworkPolicies, the seed CronJob, config
components/    postgres (in-cluster database), backup (nightly pg_dump), tls (cert-manager)
overlays/      local, staging, production
cluster/       one-time setup: namespaces and the CI deployer account; issuer.yaml for TLS
runner/        the sealed code runner (Phase 52.8): base and an overlay per environment
deploy.sh      render an overlay with a tag and hosts, apply, wait, undo on failure, seed
```

**Why the game server is one pod.** A match lives in the process's memory, so a second replica would be
a second, empty city. It uses the `Recreate` strategy: during a deploy players see "Server restarting"
and rejoin a few seconds later (measured 7 s on minikube). Grow it vertically and with `MATCH_WORKERS`
(more matches as threads in the same pod); class rooms are already threads. Deploy outside class time.
The admin and web are stateless (sessions live in PostgreSQL) and roll one pod at a time.

**What every pod gets:** non-root, read-only root filesystem, no capabilities, no service-account
token, `RuntimeDefault` seccomp, so the namespaces enforce the **restricted** Pod Security Standard.
Probes on `/health` (`/healthz` for web), a startup probe while migrations run, a 30 s grace period
(both services shut down cleanly on SIGTERM within 20 s), memory limits and no CPU limit on the game
server (throttling would stretch the tick). NetworkPolicies let only this app's pods reach the
database (where the CNI enforces them).

### The code runner (Phase 52.8)
Students' Python programs run in [Piston](https://github.com/engineer-man/piston) (MIT), never in the
game server or the admin. Its image, `ghcr.io/jacobian01/sql-heist-city-runner`, is Piston with
Python 3.12.0 built in (`deploy/runner/Dockerfile`), so the pod needs no internet.

- **Its own namespace per environment:** `heist-staging-runner` and `heist-runner` (`heist-local-runner`
  locally). Piston sandboxes every job with isolate, which needs a **privileged** container, so these
  namespaces allow privileged pods while the game's stay **restricted**. Nothing else runs there.
- **Walled in:** its NetworkPolicy lets in only the game server and the admin of the matching
  namespace, on port 2000, and lets nothing out (not even DNS); Piston also turns networking off
  inside each job. No service-account token. Each test has its own time, memory and output limits
  (`run_tests.py`); Piston bounds the whole job (20 s, 512 MB, 64 processes, 16 jobs at a time).
- **The cluster must** allow privileged pods (GKE Autopilot, for one, does not), run cgroup v2 (any
  recent distribution), have amd64 nodes (Piston publishes no other build) and enforce
  NetworkPolicy for the wall to hold (Calico, Cilium; flannel alone does not).
- **Found by the game:** each overlay sets `CODE_RUNNER_URL=http://heist-runner.<namespace>-runner.svc.cluster.local:2000`.
  The game checks it every 30 s; while it does not answer, coding questions are left out and SQL
  carries on.
- **Published by its own workflow** (`.github/workflows/runner.yml`), only when `deploy/runner` or the
  code that talks to it changes: build, start it privileged, run the isolation tests against it
  (`server/src/code/PistonRunner.sealed.test.ts`: no network, none of the runner's files, time,
  memory, output and process limits, many jobs at once), then on `main` publish it under the
  `newTag` in `deploy/k8s/runner/base/kustomization.yaml`. A tag is published once: change it to
  ship a new runner. The package is public like the app's image (checked 2026-12-16: pulled with no
  credentials), so the cluster needs no pull secret for it.
- **Deployed with the game:** `deploy.sh` rolls out the runner first. If its rollout fails it goes back
  to its previous version and the game deploys anyway, with coding questions off. `RUNNER=0` leaves
  the runner alone. A push that changes both may deploy before the new runner image exists; the
  runner then stays on its old version until the next deploy.
- **The all-in-one image** runs no runner: set `CODE_RUNNER_URL` on it to use one (it reaches the
  game and admin inside), or leave it unset and coding questions stay off.

### Cluster setup (once, by a cluster admin)
1. An ingress controller with a default IngressClass. The Ingress carries ingress-nginx annotations
   (1 h socket timeouts, 8 MB bodies for question imports); other controllers ignore them. With
   Traefik nothing else is needed; with others, check the WebSocket timeout and the body-size limit.
2. TLS: install cert-manager, then `kubectl apply -f deploy/k8s/cluster/issuer.yaml` (Let's Encrypt,
   HTTP-01 through the app's own Ingress, no e-mail needed).
   **Production skips this step:** its hosts are behind Cloudflare, which holds the certificate and
   reaches the ingress over http, so the production overlay leaves out `components/tls`. Cloudflare's
   certificate covers one level (`*.example.org`), so give the admin a name on that level too:
   `SITE_HOST=heist.example.org ADMIN_HOST=heist-admin.example.org`. Share `https://` links only.
3. `kubectl apply -k deploy/k8s/cluster`: the `heist-staging` and `heist` namespaces and in each a
   `heist-deployer` account that can manage this app in its own namespace and nothing else; and the
   runners' privileged namespaces, where each deployer may roll out only its own runner. (Run it
   again on a cluster set up before Phase 52.8.)
4. DNS: point the game host and the admin host at the ingress's address. With no domain of your own,
   a free name from the address works: `heist.<ip-with-dashes>.sslip.io` and
   `admin.heist.<ip-with-dashes>.sslip.io`.

**Storage.** Production's database and backups use the `local-path` StorageClass, each on one node's
own disk, because the cluster's Longhorn had no room for new volumes (2026-12-26). If the database's
node is down so is the game, and a lost disk means restoring last night's backup, which is kept on a
different node. Once Longhorn has room, move both: a volume cannot change class, so dump the database,
recreate the StatefulSet and its claims with `storageClassName: longhorn`, and restore.

### Secrets
`deploy/k8s/make-secrets.sh staging.env you@school.org` writes a fresh env file (random hex values,
nothing printed) with the keys of the `heist-secrets` Secret: `POSTGRES_PASSWORD`, `DATABASE_URL`,
`TICKET_SECRET`, `COOKIE_SECRET`, `INTERNAL_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`. Use a different file per environment. Either paste it into the GitHub
environment secret `APP_ENV` (each deploy syncs it into the namespace), or create it yourself and
keep it out of GitHub: `kubectl -n heist create secret generic heist-secrets --from-env-file=prod.env`.
Delete the file afterwards.

### GitHub environments
In the repository: Settings → Environments → `staging` and `production`:

| Kind | Name | Value |
|---|---|---|
| Secret | `KUBE_CONFIG` | `deploy/k8s/kubeconfig-for-ci.sh heist-staging staging.kubeconfig` (and `heist` for production) |
| Secret | `APP_ENV` | optional, the secrets file above |
| Secret | `GHCR_PULL_TOKEN` | only if the image is made private (it is public) |
| Variable | `SITE_HOST` | the game's host, e.g. `heist.school.org` |
| Variable | `ADMIN_HOST` | optional, default `admin.<SITE_HOST>` |

Give `production` required reviewers so a release waits for approval. Until `KUBE_CONFIG` is set the
deploy job only notes that it skipped, so CI stays green. The cluster's API server must be reachable
from GitHub's runners (otherwise use a self-hosted runner inside the network).

### Releasing from your own computer
`npm run release` (`deploy/k8s/release.sh`) puts the latest `main` live: it waits for CI to finish,
asks once, connects over SSH to the cluster's machine (`nst-cluster` in `~/.ssh/config`), runs
`deploy.sh` there at exactly that commit, and checks the site from outside. It is how production is
released while the cluster's API cannot be reached from GitHub. Release outside class time.

### Deploying, rolling back
- **Staging:** merge to `main`.
- **Production:** `git tag v1.2.0 && git push origin v1.2.0`, then approve the run.
- **By hand / rollback:** Actions → Deploy → Run workflow, pick the environment and an older tag
  (`sha-<commit>` or `1.1.0`). From a workstation: `SITE_HOST=heist.school.org deploy/k8s/deploy.sh production sha-<commit>`.

`deploy.sh` applies the overlay with that tag and hosts, waits for PostgreSQL and every deployment, and
**if any rollout fails it undoes all of them** and exits 1 (rehearsed: an image that cannot be pulled
went back to the previous version by itself). Then it runs the content seed (new questions only) and
the seed asks the game server to reload. `DRY_RUN=1` checks the manifests against the cluster and
changes nothing. Migrations only add, so the previous images always run on the new schema.

### Local cluster
```
minikube start && minikube addons enable ingress
deploy/k8s/local-up.sh
kubectl -n ingress-nginx port-forward svc/ingress-nginx-controller 8089:80
```
Admin http://admin.heist.localhost:8089 (the first admin is in `deploy/k8s/overlays/local/secrets.env`).
The local cluster runs in production mode, so it serves plain http only to `*.localhost` and students
need Google sign-in; the game page is http://heist.localhost:8089/?server=http://heist.localhost:8089&account=http://heist.localhost:8089
(on https the page finds both by itself). Bots can join with the cluster's ticket secret:
`BOT_TICKET_SECRET=… npm run bot -w @heist/server -- 3 ws://heist.localhost:8089/ws/game`.

## Config (env)
Set in `deploy/k8s/base/config.env` (non-secret) and the `heist-secrets` Secret.

| Variable | Service | Default | Meaning |
|---|---|---|---|
| `NODE_ENV` | both | `production` in the image | production enforces secrets, tickets, secure cookies |
| `PORT` | both | 8080 game, 8081 admin | |
| `DATABASE_URL` | both | dev cluster outside production | PostgreSQL, the only database |
| `GAME_ORIGINS` | both | localhost in development | comma-separated origins the game page is served from, e.g. `https://heist.school.org`; other origins cannot open sockets or read the lobby |
| `TRUST_PROXY` | both | off | `1`: the client's address is the first `X-Forwarded-For` entry (only behind your own proxy or ingress) |
| `TICKET_SECRET` | both | — | signs game tickets; required for the game server in production |
| `INTERNAL_SECRET` | both | — | admin → game server reloads, and the bearer token for `/metrics` |
| `COOKIE_SECRET` | admin | `TICKET_SECRET` | student session cookies |
| `GAME_SERVER_URL` | admin, seed | `http://localhost:8080` | where to send reloads (`http://heist-game:8080` in the cluster) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | admin, seed | — | the first admin, on an empty database only |
| `ADMIN_PASSWORD_HASH` | admin, seed | — | instead of `ADMIN_PASSWORD`: a hash for `ADMIN_EMAIL`, applied once per new value, also to an existing account |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | admin | off | student sign-in with Google (docs/identity.md); the redirect is `https://<SITE_HOST>/auth/google/callback`. Without them an admin can paste the client on Settings → Google sign-in |
| `ALLOWED_EMAIL_DOMAINS` | admin | any | comma-separated school domains allowed to sign in |
| `DEV_LOGIN` | admin | off | `1`: sign in by name without Google (never in production) |
| `MATCH_WORKERS` | game | 0 | N matches, each on its own thread and port, reached through `/at/<port>/` |
| `MATCH_MAP`, `MATCH_MAX_PLAYERS`, `MATCH_DUMMIES` | game | | the open match |
| `REQUIRE_TICKET` | game | on in production | `1` refuses players without a ticket outside production too |
| `CODE_RUNNER_URL` | game | off | the sealed Python runner (Piston, Phase 52); without it, or while it does not answer, coding questions are never handed out. `npm run runner:dev -- start` runs one locally at `http://127.0.0.1:2000` |
| `SANDBOX_PROCESSES`, `SANDBOX_SPARES` | game | CPUs − 1, 2 | SQL sandbox processes per match thread (about 45 MB each); set them in containers, where Node sees the whole node's CPUs |
| `RATE_LIMITS` | both | built in | JSON over the default limits, e.g. `{"connectionsPerIp":{"burst":600,"perMinute":2000}}` (docs/backend.md) |
| `LOG_LEVEL` | both | `info` | |

## Secrets (Phase 18.5)
No secret lives in the repository. `scripts/check-secrets.mjs` runs first in `npm run ci` and fails on private keys, cloud and OAuth keys, tokens, database URLs with passwords, tracked `.env` files and random-looking values assigned to `*SECRET*`/`*PASSWORD*`/`*TOKEN*` names in code. CI also runs `npm audit --audit-level=high`: a known high or critical advisory blocks the merge.

Secrets come from the environment; on Kubernetes from the `heist-secrets` Secret (see Kubernetes → Secrets above, which makes them all):

| Secret | Used by | Make it with |
|---|---|---|
| `TICKET_SECRET` | game server (required in production), admin (player sign-in) — the same value on both | `openssl rand -hex 32` |
| `INTERNAL_SECRET` | admin → game server calls — the same value on both | `openssl rand -hex 32` |
| `COOKIE_SECRET` | admin player-session cookies (defaults to `TICKET_SECRET`; set its own in production) | `openssl rand -hex 32` |
| `GOOGLE_CLIENT_SECRET` | admin Google sign-in | Google Cloud console |
| `DATABASE_URL` | both (PostgreSQL, with its password) | your database host |
| `ADMIN_PASSWORD` | admin, first start only, to create the first admin | a password manager |

In production (`NODE_ENV=production`) both services refuse to start if a required secret is missing, if one is shorter than 32 characters or a development placeholder, or if two are the same. Rotate by changing the Secret and restarting both (`kubectl -n heist rollout restart deploy/heist-game deploy/heist-admin`); tickets last 60 s and admin sessions 12 h, so a rotation signs people out at most once.

## Sizing: classes per server (Phase 19.4)
Each class room is one match on its own thread with its own pool of sandbox processes (`SANDBOX_PROCESSES` + `SANDBOX_SPARES`, 2 + 1 in the cluster). Measured with `npm run capacity -w @heist/server -- --matches 1,2,4,7 --players 100` (matches ticking back to back on a laptop, so the CPU figures are an upper bound), and the socket test of 19.1 (sending adds about a third):

| | one 100-player class | why it matters |
|---|---|---|
| Game CPU | 20–50 ms per second (2–5% of a core; the higher figure when 7 busy matches share the CPU) | the tick must stay under 15 ms |
| Memory | ~70 MB per class room, plus ~45 MB per sandbox process and ~200 MB for the server itself | |
| Grading | a few ms per Run or Submit; runaways are capped by the two-lane scheduler (19.3) | needs its own cores |

Rule of thumb: half the cores for the game, half for grading; **4 classes of 100 per game core**. A 200-player class costs about three 100-player classes.

| Machine | Classes of 100 at once | Memory to give it |
|---|---|---|
| 2 vCPU, 2 GB | 4 | ~1 GB used |
| 4 vCPU, 4 GB | 8 | ~1.5 GB used |
| 8 vCPU, 8 GB | 16 | ~2.5 GB used |

On Kubernetes this is the game pod's CPU request and memory limit (production overlay: 1 CPU, 3 GiB). Watch `/metrics` (tick p99, `anomalies`) and give the pod more before tick p99 passes 15 ms. These are laptop numbers; the cloud run of 19.1 should confirm them.

