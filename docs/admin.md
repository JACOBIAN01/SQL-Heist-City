# Admin backend (Node)

Purpose: admins/teachers **create, change, and curate SQL questions and gameplay numbers** without code changes. The game server only reads what this service writes.

## Roles
| Role | Can |
|---|---|
| admin | everything: users, all questions, global settings, rollback, hard delete |
| teacher | create/edit/disable questions, preview, import/export, manage pools; cannot manage users or global settings |

## Stack
Express (REST API; serves the built React UI under `/admin/`, with `/` redirecting there and `/legal/` beside it, so the admin can share one address with the game page), `node:sqlite` (shared DB file), zod (schemas from `shared/`), scrypt password hashing (node:crypto, no native deps), opaque session tokens stored hashed, httpOnly+sameSite=strict cookie. UI: React SPA (TypeScript + Vite; React Router, TanStack Query for data fetching), CodeMirror for SQL fields.

## Features
1. **Question CRUD** — title, story (markdown), tier 1–5, topics, schema SQL, data generator, variant params, reference SQL, compare flags, hints (text + cost), enabled.
2. **Versioning** — snapshot on every save; diff; rollback.
3. **Test & preview** — run reference on N seeds (default 20): rendered story, generated data, expected result, runtime; flags empty/degenerate/slow. "Try a student query" box.
4. **Import / export** — JSON (full) and CSV (simple); dry-run validation report; slug-based duplicate detection.
5. **Bulk actions** — enable/disable, change tier, tag.
6. **Reward mapping** — which tiers/pools back each reward (`heal:*`, `gun:*`, `ammo:*`, `vault:lockN`).
7. **Gameplay settings** — lockout, hint cost, heal amounts, loot values, round length, max players, spawn protection, weapon stats.
8. **Pools** — named question sets (e.g. "Week 3: JOINs") assignable to rooms/matches (classroom mode).
9. **Audit log** — who changed what, when.
10. **Analytics** — solve rate, median time, wrong-answer rate per question. *(Deferred: needs the game to record attempts — Phase 7+.)*
11. **Light / dark theme** — one icon toggle (sidebar foot and login page); follows the OS until clicked, then remembered per browser. SQL/JSON editor colours follow the theme.
12. **Briefs to mark** (Phase 17.11) — the queue of open briefs handed in from the game, from the teacher's own classes (admins: all). Each shows the student's write-up, queries and the rubric; the teacher scores each criterion (0 to its marks) and adds optional feedback; **Save and next** moves to the next one. The first mark adds the brief to the student's profile as one Build item (its weight available, weight × share of the rubric earned); a re-mark moves only the earned marks. `GET /api/briefs?status=&classId=`, `GET /api/briefs/:id`, `POST /api/briefs/:id/mark {marks[], feedback?}`; every mark is audited.
13. **Hot reload** — after save, calls game server `POST /internal/reload` (shared secret); active challenges keep their original version.

## Patterns used (why / how)
| Pattern | Why |
|---|---|
| Repository (`QuestionRepository`, `SettingsRepository`, `UserRepository`) | route handlers don't know SQLite; testable with in-memory fakes |
| ISP: `QuestionWriter` (admin) vs `QuestionReader` (game) | each service only gets the capability it needs |
| Command (`CreateQuestion`, `UpdateQuestion`, `Rollback`) + audit | every mutation is a named command → uniform validation, audit, versioning |
| Strategy (`ImportParser`: JSON, CSV) | add formats without touching import service |
| Facade (`QuestionAdminService`) | routes call one service for validate → save → version → audit → reload |
| Observer (`QuestionChanged` event) | reload notifier and audit subscribe independently |
| Dependency Injection via composition root | testable, no singletons |

## REST API (summary; full in api-protocol.md)
```
POST /auth/login | /auth/logout     GET /auth/me
GET/POST /questions    GET/PUT/DELETE /questions/:id
POST /questions/:id/duplicate | /enable | /disable
GET  /questions/:id/versions   POST /questions/:id/rollback/:v
POST /questions/:id/preview
POST /questions/import   GET /questions/export
GET/PUT /config/reward-map | /config/settings | /config/combat | /config/tutorial (the tutorial's fixed heal/gun/vault questions; each slug must exist) | /config/heist | /config/vehicles | /config/atmosphere | /config/city (12.4: a partial change merged field by field into the stored values, validated whole, audited)
GET/POST/PUT /pools     GET/POST/PUT/DELETE /users (admin)
GET  /analytics/questions   GET /audit
```

## Safety
- Reference/student SQL runs through the same sandbox as the game (imported library from `server/src/sql`).
- Save blocked unless the reference passes on ≥5 seeds (no error, ≤ row cap, ≥1 row unless `allow_empty`).
- Soft-delete by default; CSRF protection; login rate limit.

## Seed bootstrap
`npm run db:seed` creates the first admin from env (`ADMIN_EMAIL`, `ADMIN_PASSWORD`) and imports the 150 seed questions through the same import path teachers use.

## Gameplay settings reach a running match (12.4)
The Settings page has a card for heist rules, vehicles, day and night, and the city, drawn from whatever numbers the server sends (a new setting appears with no UI change; only edited fields are sent).
- **Heist, vehicles, day and night:** every match re-reads them when a new round starts and tells its clients (`world` message), so the cars a client predicts with are the server's. The heist numbers are rewritten in place in the running match, including locks per vault and banking time.
- **City:** the generation settings travel in the map id (`city:autumn~blocks=6~banks=4`), so a client builds exactly the server's city. A city cannot change under a running match: a new one applies to matches created afterwards (a server restart for the single in-process match).
- **Tutorial** questions were already editable (Tutorial card).

## Round replay (Phase 35.2)

The game server records every class round: where each student stood every 3 s seen from above, and the kills, cracked locks, opened vaults, banked cash and solved questions (reward keys only, never SQL). On the class page, open a finished round and press **Watch the replay**: a top-down map plays the round at 12× speed with a slider, and the last minute of events beside it. The newest 10 recordings per class are kept; older rounds keep their results table but lose the recording. See `docs/privacy.md` (`class_rounds.replay`).

## Cheat code (Phase 37)

Settings → **Cheat code** (admins only). Choose where it works (`off` by default), record the key combination, and set the code. The code is write-only: it is stored as a scrypt hash, cannot be read back, and never appears in the audit trail (which records only that it changed). Leave the code field empty to keep the current one. Each use is kept as a question with outcome `cheat`; the class's **Learning → Questions** tab lists them (student, question, round, time), and the round replay shows them too. It cannot be switched on without a code.

## Look (Phase 39)
The console has a formal look of its own and uses nothing from the game's (it never loads the game's `look.css` or its font).
- **Layout:** a navy sidebar groups the pages under **Teaching** (Classes, Briefs to mark), **Content** (Questions, Pools, My heists, Concepts, Import / Export) and **System** (Settings; Audit log and Users for admins; Privacy). Who is signed in, the theme switch and Sign out sit at its foot. Below 900 px the sidebar slides over the page from a menu button and closes when a page is picked.
- **Tokens:** `admin/ui/src/styles.css` holds every colour as a custom property: neutral slate surfaces and one blue accent. The light theme, the dark theme and the OS-dark ("System") block share the same names. `theme/tokens.test.ts` keeps the OS-dark block identical to the dark theme and holds every text and status colour to WCAG AA (4.5:1) on each surface, in both themes.
- **Pieces:** the system font at 14 px; a page header (title, description and a rule); white cards with a hairline border; tables with sticky uppercase heads, hover rows and tabular figures; focus rings on every control; pill badges; underlined tabs. Fieldsets scroll sideways instead of widening the page on a phone.
