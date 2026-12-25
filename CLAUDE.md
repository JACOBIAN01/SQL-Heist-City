# CLAUDE.md — SQL Heist City

Project brief and conventions for any Claude session working in this repo. Read `docs/rules.md` and `docs/Phases.md` before doing anything.

## What this is
A lightweight, browser-based, multiplayer 3D game (target **100 players/match**, configurable 60–200). Players are students in an empty city with **5 multi-floor banks**. They break vaults and collect cash. **Every reward — opening a vault lock, healing, a better gun, more ammo, hacks — requires solving a SQL question** shown in a LeetCode-style pop-up. Basic actions (moving, driving, punching, stealing cars, a weak starter pistol with one magazine) are free (Phases 40–47). The world never pauses while the pop-up is open, so a player can be shot mid-query and must choose: keep solving, heal, or get a gun. The question for the same reward differs per player (seeded variants).

## Non-negotiable rules (summary — full text in docs/rules.md)
1. **Phase gating.** Do one phase at a time (docs/Phases.md). At the end, stop, summarise, wait for explicit user approval.
2. **Multiple small, meaningful commits per phase.** One logical change per commit. Never one big commit.
3. **Questions are 100% configurable.** No question text, tier, reward value, cost, lockout, or hint hard-coded in game code. All live in the DB and are editable via the admin backend.
4. **Server-authoritative.** The client never sees reference solutions, never decides damage, cash, or grading.
5. **Performance budgets are requirements:** play starts within 25 MB (up to 300 MB more streams), 60 fps target and 30 fps floor on an Apple-chip MacBook Pro or a gaming laptop, server tick <15 ms at 100 players.

6. **OOP + SOLID + design patterns where they earn their place** (full rules in docs/rules.md §6 and docs/design-principles.md). Every pattern/SOLID application gets a short `// Why:` comment at the class/interface explaining the benefit. No patterns for decoration.

## Stack
- Client: TypeScript, Vite, Three.js (WebGPU, WebGL 2 as a fallback), CodeMirror 6 (SQL)
- Game server: Node.js + TypeScript, `ws`, binary protocol, 20 Hz tick
- Admin: Node.js + Express REST API + React web UI (Vite)
- DB: PostgreSQL for everything stored (questions, users, settings, players, classes, the learning record). Grading sandboxes are in-memory SQLite via Node's built-in `node:sqlite`, chosen for its authorizer hook. Requires Node ≥ 24
- Tests: Vitest; Playwright for UI smoke tests
- Monorepo with npm workspaces: `client/ server/ admin/ shared/`

## Layout
```
client/   browser game + SQL pop-up
server/   authoritative game server, grader, variant generator
admin/    question/config management API + UI
shared/   protocol types, constants, schemas (zod)
docs/     all design docs (this folder is the source of truth)
```

## Commands
```
npm install
npm run dev:server     # game server  http://localhost:8080  (/health)
npm run dev:admin      # admin API :8081 + React UI http://localhost:5174/admin/
npm run dev:client     # game client  http://localhost:5173
npm test               # vitest, all workspaces
npm run lint | typecheck | format
npm run build          # admin UI + client bundles
npm run ci             # everything CI runs: format check, lint, typecheck, test, build
npm run db:seed        # import content/questions/*.json (skips existing; --update to overwrite)
npm run questions:validate   # QA gate for content files (100 seeds each)
npm run user:create -w @heist/admin -- --email you@school.test --password '…' [--role admin|teacher]
npm run bot -w @heist/server -- 3    # dev bots that walk in circles (needs the game server running)
npm run runner:dev -- start   # the sealed Python runner (Piston in Docker); then CODE_RUNNER_URL=http://127.0.0.1:2000
npm run load:bots -- --players 60,100,200 --seconds 20   # server tick cost per player count (in-process; add --mode socket for real clients)
npm run load:bots -- --code http://127.0.0.1:2000   # 100 students submitting Python to that runner beside 100 bots
npm run look -- --out <folder>   # photographs and times the views the look is judged by (client on :5173)
npm run fuzz:sql -w @heist/server -- --iterations 3000 --seed x   # SQL sandbox fuzzer (runs nightly with 10 000)
deploy/k8s/local-up.sh                          # the Kubernetes manifests on minikube with locally built images
npm run release        # put the latest main live over SSH, once CI has passed (asks first)
SITE_HOST=heist.school.org deploy/k8s/deploy.sh production sha-<commit>   # deploy a GHCR tag (CI does this)
```
- Production: one image on GHCR (`ghcr.io/jacobian01/sql-heist-city`, amd64+arm64; its first argument picks `server`, `admin`, `web` or `seed`) runs on Kubernetes from `deploy/k8s`; CI publishes and deploys (docs/deployment.md). The game server is a single pod (match state is in memory). Students' Python runs in a second image, `ghcr.io/jacobian01/sql-heist-city-runner` (Piston with Python, `deploy/runner`), in its own privileged namespace per environment (`deploy/k8s/runner`), published by `.github/workflows/runner.yml`.
- TypeScript is pinned to 6.0.x until typescript-eslint supports 7.
- Game server env: `PORT` (default 8080), `GAME_ORIGINS` (pages allowed to open sockets and read the lobby; localhost is allowed outside production), `MATCH_WORKERS=N` runs N matches each in its own thread on its own port (clients ask `GET /lobby` where to connect; 0 = one in-process match), `/metrics` serves tick time, players and bandwidth.
- Database: PostgreSQL only (`DATABASE_URL`; outside production the private cluster from `npm run pg:dev -- start` on port 54329, which `dev:server` and `dev:admin` start). SQLite remains only as the in-memory grading sandbox.
- Admin env: `ADMIN_EMAIL` + `ADMIN_PASSWORD` (create the first admin on an empty DB), `INTERNAL_SECRET` + `GAME_SERVER_URL` (hot reload to the game server; same `INTERNAL_SECRET` on the game server).

## Conventions
- TypeScript strict, no `any` without a comment. ESM everywhere.
- Shared message/types only in `shared/`; never duplicate a type across workspaces.
- Gameplay numbers are fixed values in `shared/src/config`. Only a school's choices are DB settings, edited in the admin: challenge rules, reward tiers, name rules, privacy, game modes, the story, the cheat code, the Google client.
- Commit messages: imperative, <=72 chars subject, body explains why. Tests ship in the same commit as the code.
- Comments only where the *why* is non-obvious.

## Doc index
Architecture.md · system-design.md · Phases.md · rules.md · design-principles.md · frontend.md · backend.md · admin.md · questions.md · gameplay.md · api-protocol.md · testing.md · deployment.md · city-kit.md (all in `docs/`)
