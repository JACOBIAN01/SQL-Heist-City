# Launch plan

Written 2026-11-22 from a review of the repo, `docs/release-checklist.md`, `docs/inputs-needed.md` and CI history. The go/no-go rule stays the checklist's: no ⬜ or ⛔ row without evidence or the owner's written acceptance.

## Where things stand
- **Built:** phases 0–37. 888 TypeScript files, 2 774 tests, 268 questions. First load is 3.5 MB (budget 8 MB). Locally, 100 players tick at p99 5.8 ms (budget 15 ms).
- **Not launched because:** every open row in the checklist waits on something outside the code: cloud, domain, OAuth, legal review, rating, pentest, devices, schools.
- **But the code is not green right now.** The review found three problems that block launch on their own:

| # | Problem | Evidence | Severity |
|---|---|---|---|
| B1 | **SQL sandbox escape.** `authorize()` denies `pragma_*` table functions with a case-sensitive `startsWith('pragma_')`, so `SELECT * FROM pRAgmA_database_list` runs. It leaks SQLite internals, and other pragma functions may leak more. The nightly fuzzer has caught it every night since about 2026-10-22, and nobody looked. | `server/src/sql/SqlSandbox.ts:167`; Nightly `sql-fuzz` job | Critical (rule 4, server-authoritative sandbox) |
| B2 | **CI on `main` has been red since 2026-10-22.** `npm audit --audit-level=high` fails on vite, zod, undici and qs (4 high, 10 moderate). Each of the last three pushes failed in under 40 s, so lint, tests and build never ran on GitHub. | `gh run list -w CI` | High |
| B3 | **A date-dependent test is failing.** `PrivacyRetention.test.ts` pins the job's clock to 2026-10-17, but `ClassRepository.archive()` stamps the real time (`now()` / `new Date()`). The test began failing once the real date passed START + 20 days. Production behaviour is fine (both clocks are real there), but local `npm run ci` exits 1. | `admin/src/players/PrivacyRetention.test.ts:101`, `server/src/classes/ClassRepository.ts:202,409` | Medium |

**Update 2026-11-22: B1–B3 are fixed** (commits `cddb66a`, `ca2bc61`, `a1dd7bd`), and the Actions versions are bumped. Local `npm run ci` is green, and the 10 000-case fuzz run on the seed that failed now passes. Still to do in Stage 0: a green GitHub run after the push, then three green nights.

Also: GitHub Actions warns that `actions/checkout@v4` and `setup-node@v4` target the deprecated Node 20. The cheat code was shared in chat and has to be replaced from the admin page before launch (checklist row).

## Scope recommendation
Phases 26–37 were planned as post-launch work and they are already built: cops and robbers, duels, ghosts, kill-cam, replays, squads, the radio, the cheat code. Each one adds surface for the pentest, the playtests and the pilot. **Launch with the core loop**: classroom rounds, heists, the teaching loop and analytics. Keep the extra modes off (or classroom-opt-in) for the pilot and turn them on after launch as the tuning data comes in. The cheat code stays `scope: off` in production.

## Stages

### Stage 0: get green (code only, about 2–3 days)
1. Fix B1: compare case-insensitively. Also deny `SQLITE_PRAGMA` explicitly and audit every other name check in the authorizer for case. Add the four fuzz cases as regression tests. Run `fuzz:sql` with 10 000 iterations and several seeds.
2. Fix B2: `npm audit fix`, then rebuild and retest. Pin anything that resists.
3. Fix B3: give `archive()` the injected clock, or build the test's START from `Date.now()`.
4. Bump the GitHub Actions versions to Node 24.
5. Exit when `npm run ci` is green locally and on GitHub, and the nightly is green **3 nights running** (checklist row "Tests").

### Stage 1: infrastructure (owner inputs, start now, about 1–2 weeks)
The critical path. Nothing in stages 2–4 can start without it.
- #10 a Kubernetes cluster (any provider; an ingress controller and cert-manager), domain (or a free `sslip.io` name), alert address. Apply `deploy/k8s/cluster`, then fill the `staging` GitHub environment (`KUBE_CONFIG`, `APP_ENV`, `SITE_HOST`); docs/deployment.md, "Kubernetes". Update 2026-12-10: the image, the GHCR publishing, the manifests and the deploy workflow are built and tested on a local cluster (Phase 38); since 2026-12-11 one public image (`ghcr.io/jacobian01/sql-heist-city`) serves all three parts, and a staging deploy of it with the CI account works.
- #3 database: the in-cluster PostgreSQL with its nightly backup is ready to use; or a managed PostgreSQL (drop the component, point `DATABASE_URL` at it). Either way, a restore drill on the real one (20.3).
- #1 / #2 Google OAuth client and allowed school domains → real sign-in on staging.
- DNS for the game and admin hosts, Let's Encrypt certificates through cert-manager, optionally a CDN in front of `/assets/*` (20.6).
- Rehearse a release and its rollback on the real staging cluster (Actions → Deploy with an older tag).
- Exit when a merge to `main` deploys to staging, the game loads over HTTPS/WSS, and Google sign-in works.

### Stage 2: prove it on staging (about 2–3 weeks, in parallel)
| Track | Owner input | Exit |
|---|---|---|
| Load: 100 and 200 socket clients on cloud machines (19.1) | #15 | tick p99 < 15 ms at 100; numbers in `performance.md` |
| Pentest: send `docs/pentest-brief.md` (tell the tester about B1 and its fix) | #14 | report in; every high or critical fixed |
| Devices: 3 low-end Chromebooks, a gamepad and a touch screen (22.6) | #9 | 30 fps floor met; table filled |
| Internal playtests ×3, then a bug bash (23.5, 23.7) | people | no S1/S2 open |
| Browser tests: add vault → carry → bank and the review screen (23.2 gap) | — | in CI |

### Stage 3: legal and rating (long lead, start in week 1)
- #11 a lawyer reviews `docs/legal/` (COPPA, GDPR, DPDP), the operator details get filled in, then `reviewed: true` removes the draft banner.
- #12 submit the IARC questionnaire (`docs/legal/rating.md`), then set the minimum age in Settings → Privacy.
- #8 Hindi: either a native review or a **written decision to launch English-only** (allowed by the go/no-go rule).
- These usually take weeks of calendar time. They must be finished before any student data is collected in the pilot.

### Stage 4: pilot (about 3–4 weeks including fixes)
- #13 2–3 schools, classes of 60+, the plan in `docs/review/pilot-plan.md` (approve it first). 4 sessions over 2 weeks, plus pre- and post-tests.
- Plan around school calendars. The December/January break probably pushes this to **mid-January 2027**.
- Write the pilot report (24.3) and fix its critical and major findings (24.4). Re-score `docs/review/scorecard.md` (36.1) with that evidence.
- #4 / #5 / #6: confirm the RCSBE marks scale and export columns, and have a teacher review the tags before teachers rely on the reports.

### Stage 5: go live
1. Walk `release-checklist.md` row by row. Accept the leftovers in writing; they go in the release notes.
2. Set a fresh cheat code and confirm `scope: off`. Turn the extra modes off as decided above.
3. Fresh backup (`kubectl create job --from=cronjob/heist-backup`), then push the release tag and approve the production deploy, then a round with socket bots, then 15 minutes watching tick p99 and errors.
4. Name an on-call person, and route Alertmanager to them.
5. First two weeks: daily triage of `msg="client error"`, anomalies and grader timeouts (25.4).
6. First 30 days: tune tiers, times and rewards from attempt data (25.5). Open the extra modes one at a time.

## Indicative timeline
| Week of | Stage |
|---|---|
| 23 Nov | 0 (green), then 1 starts; send #11, #12 and #14 requests |
| 30 Nov – 14 Dec | 1 done; 2 running |
| 14 Dec – 4 Jan | 2 finishes; legal and rating come back; school break |
| 11 Jan – 7 Feb | 4 pilot and fixes |
| ~9 Feb 2027 | 5 go/no-go and production deploy |

The dates move with the owner inputs. The critical path is #10 (cloud), then staging, then pentest and pilot, with legal running alongside.
