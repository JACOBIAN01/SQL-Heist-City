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
11. **Light / dark theme** — Light, Dark or Auto in the account menu (and an icon toggle on the login page); follows the OS until picked, then remembered per browser. SQL/JSON editor colours follow the theme.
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
- A coding question (Phase 52.6): on those 5 seeds its solution must pass every test (written outputs included) and its starter must fail at least one. That needs the code runner (`CODE_RUNNER_URL`); without one, or while it does not answer, the question is saved unchecked and the editor says so (`GET /api/questions/code-runner` → `{configured, available}`).
- Soft-delete by default; CSRF protection; login rate limit.

## Seed bootstrap
`npm run db:seed` creates the first admin from env (`ADMIN_EMAIL`, `ADMIN_PASSWORD`) and imports the 150 seed questions through the same import path teachers use.

## What the Settings page edits (Phase 49)
Only what a school decides: challenge rules (lockout, cooldowns, hint costs, free hint steps, which task kinds each reward asks), reward tiers, name rules, privacy, game modes, the story, the cheat code (admins only) and the Google sign-in client (admins only). Privacy, modes and the story are drawn by one generic card from whatever the server sends; only edited fields are sent. Everything else the game uses (heist rules, guns, cars, day and night, the city, XP and ranks, the city database, dialect packs, reward icons, learning measures, the tutorial's questions) is a fixed value in `shared/src/config`, changed in code and released like any other change.

**Age answers** (Settings → Students, admins only) is an action, not a setting: find a student who gave a wrong birth year and reset their answer (`POST /api/players/:id/age/reset`), so the game asks again. It only undoes "too young", never lets anyone in by itself, and is audited as `age_reset`.

## Round replay (Phase 35.2)

The game server records every class round: where each student stood every 3 s seen from above, and the kills, cracked locks, opened vaults, banked cash and solved questions (reward keys only, never SQL). On the class page, open a finished round and press **Watch the replay**: a top-down map plays the round at 12× speed with a slider, and the last minute of events beside it. The newest 10 recordings per class are kept; older rounds keep their results table but lose the recording. See `docs/privacy.md` (`class_rounds.replay`).

## Cheat code (Phase 37)

Settings → **Cheat code** (admins only). Choose where it works (`off` by default), record the key combination, and set the code. The code is write-only: it is stored as a scrypt hash, cannot be read back, and never appears in the audit trail (which records only that it changed). Leave the code field empty to keep the current one. Each use is kept as a question with outcome `cheat`; the class's **Learning → Questions** tab lists them (student, question, round, time), and the round replay shows them too. It cannot be switched on without a code.

## Look and layout (Phases 39 and 50)
The console has a formal look of its own, in the style of Newton School of Technology's platform, and uses nothing from the game's (it never loads the game's `look.css` or its font).
- **Places (50.1):** a white top bar with five places: **Home**, **Classes**, **Questions**, **Marking** (with the number of briefs waiting) and **Library**. Admins have a sixth, **School**. Library holds question pools, concept cards and custom heists as tabs; School holds settings, people and the audit log. Old addresses (`/pools`, `/settings`, `/users`…) redirect. The account button (initials) holds who is signed in, the theme, the privacy policy and Sign out. Below 960 px the places open from a menu button.
- **Home (50.2):** a welcome panel with the two common actions (new class, write a question), a "Needs you" list (briefs to mark, school terms to accept, a first class to create) and the teacher's classes as cards.
- **A class (50.3):** six tabs, each with its own address: Overview (the room, a ready-to-play checklist and the join code), Students (who joined, squads), Questions (what is released, pre- and post-test), Rounds (finished rounds, the league), Learning and Setup. Setup asks for name, game mode, round length and banks; the SQL dialect, squads, city seed and room size are under "More options", and the school terms sit above it.
- **Writing a question (50.4):** three steps (Story; Tables and data; Answer), then "Try it". The task kind is a list; its JSON shows only for kinds that need more than a plain query. A new question's slug follows its title until edited. Slug, marks, RCSBE, Bloom and story themes are under "More options". Import and export are a button on the question bank. A Python question has its own steps: Story; Tests (the values that change per student, then each test's input, whether students see it, and its output, written or taken from the solution; how output is compared); Solution (starter and solution code, with a note on whether saving can run them). Its SQL fields are kept in the draft but not saved. "Try it" runs a program typed in as the student's.
- **Settings (50.5):** three groups, Gameplay (challenge rules, reward tiers, modes, story), Students (names, privacy) and Sign-in and security (Google, the cheat code).
- **Tokens:** `admin/ui/src/styles.css` holds every colour as a custom property: cool white surfaces, Newton blue (`#0a63e8`) for where you are and the one thing to do, amber only for what needs a teacher, and near-black "night" cards for live things (classes and the room), which carry the game's skyline at dusk. The light theme, the dark theme and the OS-dark block share the same names. `theme/tokens.test.ts` keeps the OS-dark block identical to the dark theme and holds text, status, amber and night-card colours to WCAG AA (4.5:1) in both themes.
- **Pieces:** the system font; a page head (an optional way back, the title, one line of description and the page's actions); white cards with a hairline border; tables with tabular figures; focus rings on every control; underlined tabs that scroll in one row on a phone; segmented switches for views within a page; folded "More options" for what most people never change.