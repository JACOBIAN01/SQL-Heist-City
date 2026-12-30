# Phases

## How to read this
- A **Phase** is a big milestone. It ends with a **user approval gate**: stop, summarise, wait.
- A **Subphase** (e.g. `1.3`) does **exactly one clear thing**, has a one-line **Done when**, and lands as **one or more small commits**.
- Status lives here and is updated in the same commit that finishes the work.

### Status legend
| Mark | Meaning |
|---|---|
| ⬜ Not started | |
| 🟦 In progress | being worked on now |
| 🟨 In review | built, waiting for user approval |
| ✅ Done | approved |
| ⛔ Blocked | waiting on a decision |

### Progress board
| Phase | Name | Status |
|---|---|---|
| 0 | Docs & scaffold | ✅ Done |
| 1 | Question engine | ✅ Done |
| 2 | Admin backend + UI | ✅ Done |
| 3 | Seed content (150 questions) | ✅ Done |
| 4 | SQL pop-up UI | ✅ Done |
| 5 | Walk & shoot sandbox | ✅ Done |
| 6 | Scale core (60/100/200) | ✅ Done |
| 7 | Heist loop v1 | ✅ Done |
| 8 | City, vehicles, atmosphere | ✅ Done |
| 9 | Banks 2–5, weapons, UX | ✅ Done |
| 10 | Polish: sound, SQL pop-up, tutorial | ✅ Done |
| 11 | Bank design | ✅ Done |
| 12 | Known gaps | ✅ |
| 13 | Identity and persistence (Google sign-in, PostgreSQL) | ✅ |
| 14 | Classroom mode | ✅ |
| 15 | Learning analytics (RCSBE and Bloom, live radars) | ✅ |
| 16 | Teaching loop | ✅ |
| 17 | Question types and content (filling R, C, B, E) | ✅ |
| 18 | Security hardening | 🟨 18.1–18.5 done; 18.6 waits for an external tester |
| 19 | Scale proof | 🟨 19.2–19.5 done; 19.1 cloud run waits for machines |
| 20 | Operations and deployment | 🟨 20.1, 20.4, 20.5, 20.7 done, 20.6 verified locally; 20.2–20.3 wait for the owner's cloud |
| 21 | Privacy and compliance | 🟨 built; legal review and the rating wait for the owner |
| 22 | Settings, accessibility and devices | 🟨 built; the real-device pass (22.6) and a native review of the Hindi draft (22.7) wait for the owner |
| 23 | Game test plan | 🟨 23.1–23.4 built; 23.5–23.7 need people (playtests, students, bug bash) |
| 24 | Classroom pilot | 🟨 plan ready; the pilot needs schools (#13) |
| 25 | Launch checklist and release | 🟨 checklist ready; the walk and the deploy wait for the owner |
| 26 | Progression and the meta-loop | 🟨 built (26.1–26.9) |
| 27 | Squads and roles | 🟨 built; role balance waits for a playtest |
| 28 | Game modes | 🟨 built |
| 29 | Living city | ✅ done, awaiting approval |
| 30 | Exploration and freedom | ✅ done, awaiting approval |
| 31 | Missions and heist structure | ✅ done, awaiting approval |
| 32 | Story and characters | ✅ built; 32.1 and 32.4 await the owner |
| 33 | SQL in the world: queries as superpowers | ✅ done; the balance playtest waits for 36.1 |
| 34 | Breakthrough features | ✅ done |
| 35 | Polish | 🟨 |
| 36 | GTA scorecard gate | 🟨 |
| 37 | Cheat code (owner's skip) | ✅ done (owner to set the real code) |
| 39 | Visual identity: a crime-city look for the game, a formal admin | 🟨 built; waits for the owner's look at it |
| 40 | GTA feel: Body and camera | 🟦 |
| 41 | GTA feel: Cars | 🟨 |
| 42 | GTA feel: Gunfights | 🟨 |
| 43 | GTA feel: A living street | 🟨 |
| 44 | GTA feel: Wanted level | 🟨 |
| 45 | GTA feel: SQL as your phone | 🟨 |
| 46 | GTA feel: Heists and opening | 🟨 |
| 47 | GTA feel: Bigger world | 🟨 |
| 53 | A new engine (WebGPU) | ✅ |
| 54 | Light | ✅ |
| 55 | Night city | ✅ |
| 56 | Sky and weather | ✅ |
| 57 | Cars | ✅ |
| 58–64 | Buildings, streets, nature, people, action, banks, sound and camera | ✅ Done |
| 65 | Final check | 🟦 waits for real laptops and a decision |

---
## Phase 0 — Docs & scaffold  ✅
Goal: agreed design + an empty monorepo that builds and tests.

| # | Subphase (one thing) | Done when | Status |
|---|---|---|---|
| 0.1 | Write all design docs | docs reviewed by user | ✅ Done |
| 0.2 | Create npm-workspaces monorepo (`client server admin shared`) | `npm install` works | ✅ Done |
| 0.3 | TypeScript base config shared by all workspaces | `npm run typecheck` passes | ✅ Done |
| 0.4 | Lint + format (ESLint, Prettier, editorconfig) | `npm run lint` passes | ✅ Done |
| 0.5 | Test runner (Vitest) with one sample test per workspace | `npm test` passes | ✅ Done |
| 0.6 | Hello-world server (`/health`) | curl returns ok | ✅ Done |
| 0.7 | Hello-world admin (Express `/health` + React page) | page loads | ✅ Done |
| 0.8 | Hello-world client (Vite + blank Three.js scene) | cube renders | ✅ Done |
| 0.9 | CI workflow (lint, typecheck, test) | pipeline file runs locally | ✅ Done |

---
## Phase 1 — Question engine (server only, no UI)  ✅
Goal: store, vary, and safely grade SQL questions.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 1.1 | Shared types + zod schemas for a question template | schema validates the sample in questions.md | ✅ Done |
| 1.2 | SQLite schema + migrations (questions, versions, hints, reward_map, settings) | migrations run on empty DB | ✅ Done |
| 1.3 | `QuestionRepository` (read/write interfaces + SQLite impl + in-memory fake) | CRUD tests pass | ✅ Done |
| 1.4 | Seeded `Rng` | same seed → same sequence | ✅ Done |
| 1.5 | Param resolver (`pick`, `int`, `date`, `bool`) | params deterministic per seed | ✅ Done |
| 1.6 | `DataGenerator` factory (serial, pick, int, fk, …) | generated tables deterministic per seed | ✅ Done |
| 1.7 | `VariantBuilder` (story + schema + data + reference SQL from a seed) | two seeds → two different variants | ✅ Done |
| 1.8 | SQL sandbox (in-memory SQLite, authorizer, SELECT-only) | dangerous SQL blocked | ✅ Done |
| 1.9 | Sandbox limits (timeout, row cap, worker thread) | infinite recursive CTE is killed | ✅ Done |
| 1.10 | `ResultComparator` (ordered/unordered, aliases, tolerance) | equivalent queries match | ✅ Done |
| 1.11 | `FeedbackBuilder` (non-leaky hints) | hints never contain reference SQL | ✅ Done |
| 1.12 | `Grader` (ties sandbox + comparator) | right answer ✔, wrong ✘ | ✅ Done |
| 1.13 | `QuestionSelector` (per reward, no repeats per player) | no repeat until pool exhausted | ✅ Done |
| 1.14 | `ChallengeService` facade (issue / run / submit, lockout) | full flow test passes | ✅ Done |

---
## Phase 2 — Admin backend + UI (Express + React)  ✅
Goal: teachers configure everything about questions.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 2.1 | Admin server skeleton (Express, error handling, zod validation middleware) | `/health` + validation test | ✅ Done |
| 2.2 | Users + login/logout (scrypt, session cookie) | login test passes | ✅ Done |
| 2.3 | Role guard (admin / teacher) | forbidden routes return 403 | ✅ Done |
| 2.4 | Question CRUD API | create/read/update/disable works | ✅ Done |
| 2.5 | Versioning + rollback | edit then rollback restores old | ✅ Done |
| 2.6 | Audit log | each change recorded | ✅ Done |
| 2.7 | Preview/test endpoint (reference × N seeds, try student query) | returns per-seed results | ✅ Done |
| 2.8 | Save-time validation (reference must pass ≥5 seeds) | bad question rejected | ✅ Done |
| 2.9 | Import/export (JSON, CSV, dry-run) | round-trip is lossless | ✅ Done |
| 2.10 | Settings + reward-map API | values persist and validate | ✅ Done |
| 2.11 | Pools API | pool CRUD works | ✅ Done |
| 2.12 | Hot-reload signal to game server | game picks up edit without restart | ✅ Done |
| 2.13 | React shell (routing, login page, layout) | can log in from UI | ✅ Done |
| 2.14 | UI: question list (filter, enable/disable) | list matches API | ✅ Done |
| 2.15 | UI: question editor (CodeMirror fields) | create/edit from UI | ✅ Done |
| 2.16 | UI: preview panel | shows variants/results | ✅ Done |
| 2.17 | UI: import/export | upload and download works | ✅ Done |
| 2.18 | UI: settings + reward-map editor | changes reach the game | ✅ Done |
| 2.19 | UI: pools, versions/diff, audit, users (analytics deferred — needs game attempt data) | each page renders real data | ✅ Done |

---
## Phase 3 — Seed content: 150 questions  ✅
Goal: ship 150 curated, editable questions.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 3.1 | `questions:validate` script (reference × 100 seeds, uniqueness, runtime) | runs on sample set | ✅ Done |
| 3.2 | Shared datasets (names, branches, items) for generators | referenced by questions | ✅ Done |
| 3.3 | Tier 1 — 30 questions | validator green | ✅ Done |
| 3.4 | Tier 2 — 30 questions | validator green | ✅ Done |
| 3.5 | Tier 3 — 30 questions | validator green | ✅ Done |
| 3.6 | Tier 4 — 30 questions | validator green | ✅ Done |
| 3.7 | Tier 5 — 30 questions | validator green | ✅ Done |
| 3.8 | `db:seed` (first admin + import via admin path) | fresh DB has 150 questions | ✅ Done |
| 3.9 | User spot-check in admin UI | user approves content | ✅ Done |

---
## Phase 4 — SQL pop-up UI  ✅
Goal: LeetCode-style, non-blocking panel, demo against real server.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 4.1 | Panel shell (layout, open/minimise, translucent overlay) | opens over a dummy canvas | ✅ Done |
| 4.2 | Problem pane (story, schema, sample rows) | renders a server payload | ✅ Done |
| 4.3 | CodeMirror SQL editor | typing + highlighting works | ✅ Done |
| 4.4 | Run (free preview) wired to server | preview rows shown | ✅ Done |
| 4.5 | Submit wired + result/feedback display | ✔/✘ shown | ✅ Done |
| 4.6 | Lockout countdown + hint button | lockout enforced from server value | ✅ Done |
| 4.7 | Task switcher (Heal / Gun / Vault) + draft saving | switch keeps drafts | ✅ Done |
| 4.8 | Timer + expiry handling | expired challenge closes cleanly | ✅ Done |
| 4.9 | Polish: responsive, keyboard shortcuts, bundle-size check | within budget | ✅ Done |

---
## Phase 5 — Walk & shoot sandbox  ✅
Goal: movement and combat feel good with 2+ real players.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 5.1 | Test map + lighting | scene renders at 60 fps (11 draw calls, ~600 tris) | ✅ Done |
| 5.2 | Local movement (walk, run, jump, crouch) | feels responsive | ✅ Done |
| 5.3 | Third-person camera + pointer lock | smooth orbit/aim | ✅ Done |
| 5.4 | Character model + animations | idle/walk/run play | ✅ Done |
| 5.5 | Binary protocol codec (`shared/`) | encode/decode tests pass | ✅ Done |
| 5.6 | Server tick loop + join/leave | two clients connect | ✅ Done |
| 5.7 | Server-side movement + collisions | no wall-walking | ✅ Done |
| 5.8 | Client prediction + reconciliation | no rubber-band at 100 ms | ✅ Done |
| 5.9 | Remote player interpolation | smooth other players | ✅ Done |
| 5.10 | Weapon fire (hitscan) + hit validation | hits registered by server | ✅ Done |
| 5.11 | Lag compensation | hits land at 100 ms latency | ✅ Done |
| 5.12 | Health, death, respawn | full kill cycle works | ✅ Done |

---
## Phase 6 — Scale core (60 → 100 → 200)  ✅
| # | Subphase | Done when | Status |
|---|---|---|---|
| 6.1 | Bot harness (`load:bots`) | spawns N scripted players | ✅ Done |
| 6.2 | Metrics (tick ms, bytes/s) + `/metrics` | visible numbers | ✅ Done |
| 6.3 | Baseline measurement (no optimisation) | numbers recorded in docs | ✅ Done |
| 6.4 | Spatial hash grid for players **and static colliders** (cell = 64 m chunk for AOI, 8 m for colliders; see city-kit.md §5) | neighbour and box queries tested; stepBody/rays only test nearby boxes | ✅ Done |
| 6.5 | AOI snapshots with tiered rates | bandwidth drops | ✅ Done |
| 6.6 | Delta compression + quantisation (int16 × 2 cm positions, world ≤ ±650 m) | <4 KB/s/client | ✅ Done |
| 6.7 | Object pools (no per-tick allocation) | GC pauses gone | ✅ Done |
| 6.8 | Match worker threads | one match per thread | ✅ Done |
| 6.9 | Tuning + 60/100/200 report | 100 bots under 15 ms tick | ✅ Done |

---
## Phase 7 — Heist loop v1 (one bank)  ✅
| # | Subphase | Done when | Status |
|---|---|---|---|
| 7.1 | Bank layout format + Bank 1 shell and lobby (logical walls → colliders; art from kit pieces, see city-kit.md) | walk inside | ✅ |
| 7.2 | Floors and stairs (the elevator is a teleport interaction, so it moves to 7.3) | reach every floor | ✅ |
| 7.3 | Interaction system (press F near object) + elevator | prompts + server validation | ✅ |
| 7.4 | Vault + lock state (persistent) | locks tracked server-side | ✅ |
| 7.5 | Vault lock ⇄ SQL challenge wiring | solve → lock opens | ✅ |
| 7.6 | Loot bags + carry/drop | drop on death works | ✅ |
| 7.7 | Safehouses + banking | cash banked, score updates | ✅ |
| 7.8 | Heal via SQL (3 tiers) | HP rises per tier | ✅ |
| 7.9 | Gun unlock via SQL + ammo refill | weapon granted | ✅ |
| 7.10 | Quick menu (Tab) + HUD | switch tasks mid-fight | ✅ |
| 7.11 | Death/respawn at hospital + spawn protection | rules from gameplay.md | ✅ |
| 7.12 | Scoreboard + round timer + win condition | round ends with winner | ✅ |

---
## Phase 8 — City, vehicles, atmosphere  ✅
Built from the Quaternius Downtown City MegaKit (CC0). Design: `city-kit.md`.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 8.1 | Kit build pipeline (`tools/city/`): ~60 light pieces, ≤ 6 atlas texture sets, WebP ≤ 3 MB, `kit.glb` + `kit.json` | one file loads; size report in docs | ✅ 66 pieces, 1 texture array + decals, 1.06 MB (city-kit.md §6) |
| 8.2 | Seeded `CityLayout` in `shared/` (roads, 64 m blocks, lots, bank/safehouse sites) → `GameMap` colliders | same seed = same city on server and client | ✅ `MATCH_MAP=city[:seed]`, client follows the server's map (backend.md "The city") |
| 8.3 | Facade grammar → kit placements, merged per chunk per material, fake-interior windows | a block renders with the kit | ✅ 25 chunks, ≤ 2 draw calls each (frontend.md "City art") |
| 8.4 | Chunk streaming + LOD (box impostors far, character LOD) | smooth traversal, draw calls < 200 | ✅ city ≈ 60 calls; detail built a chunk per frame (frontend.md "Streaming") |
| 8.5 | Day/night + fog + sky | cycle works | ✅ a 30-minute day from the match clock; lit windows at night (frontend.md "Day and night") |
| 8.6 | Post-FX (FXAA + bloom) | fps budget kept | ✅ steps down automatically when frames stay over 18 ms (frontend.md "Post-processing") |
| 8.7 | Vehicle physics (sedan; car models hand-downloaded or procedural) | drive and collide | ✅ Quaternius Cars pack; shared `stepVehicle`; `?drive` test drive (gameplay.md "Vehicles") |
| 8.8 | Vehicle enter/exit + networking | other players see it | ✅ server-owned cars, F in/out, protocol 4 vehicle records, predicted driving (gameplay.md "Vehicles") |
| 8.9 | Sports car + bike | all 3 drivable | ✅ sedan, sports, SUV drivable; bike dropped by decision (no model in the pack) |
| 8.10 | Spatial audio | footsteps, shots, ambience | ✅ every sound made in code as a stand-in (0 KB), 3D via Web Audio (frontend.md "Audio") |
| 8.11 | Perf pass | 60 fps, <8 MB load | ✅ 2.9 MB load (CI-enforced), ~250k tris / 55 calls in the city, 100 players 1.4 ms a tick (frontend.md "Perf pass"); fps on a real integrated GPU still to confirm by hand |

---
## Phase 9 — Banks 2–5, weapons, UX  ✅
| # | Subphase | Done when | Status |
|---|---|---|---|
| 9.1 | Bank 2 (new layout, same kit pieces and grammar) | playable | ✅ "City Trust", 4 storeys, on the tier-2 city site (backend.md "Bank layouts") |
| 9.2 | Bank 3 | playable | ✅ "Metro Capital", 4 storeys, door and vault off-centre (backend.md "Bank layouts") |
| 9.3 | Bank 4 | playable | ✅ "Grand Reserve", 5 storeys, two stair cores (backend.md "Bank layouts") |
| 9.4 | Bank 5 | playable | ✅ "Federal Vault", 6 storeys, split climb, vault behind an anteroom (backend.md "Bank layouts") |
| 9.5 | Remaining weapon tiers (SMG, shotgun, rifle, sniper) | stats from config | ✅ falloff, move spread, aiming/zoom/scope, recoil; admin Guns editor; server sends the numbers (gameplay.md "Combat") |
| 9.6 | Minimap + vault-progress markers | markers update live | ✅ rotating minimap, bank progress rings + alarm pulse, safehouses, bags (frontend.md "Minimap") |
| 9.7 | Killfeed + alarm/bounty events | events visible | ✅ alarm / vault open / banked / bounty lines in the feed; wanted players on the minimap; bounty reward (gameplay.md "Alarms, bounties and the feed") |
| 9.8 | Tutorial level | new player completes it | ✅ private room per player at `?tutorial`, 7 steps judged by the server, guide card + beacon; a scripted player completes it in tests (gameplay.md "Tutorial") |
| 9.9 | Round-end awards screen | awards shown | ✅ six awards tallied from heist events, shown as cards above the final standings (gameplay.md "Round awards") |

---
## Phase 10 — Polish: sound, SQL pop-up, tutorial  ✅
Quick fixes that improve play right away, before the bank work.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 10.1 | Quieter wind | default ambience lower everywhere; the sound board still plays it | ✅ 0.18 → 0.08 (`ambienceVolume`) |
| 10.2 | Expected output in the SQL pop-up: output columns + a worked example on separate example data (never the real answer) | every challenge shows it; the QA gate passes for all 150 questions | ✅ `ExampleBuilder`; pop-up, admin preview and QA gate show/check it (questions.md "Worked example") |
| 10.3 | Tutorial: one fixed question per task (heal, gun, vault), same for everyone every run, solution free | every tutorial run asks the same 3 questions; "Show solution" fills the editor at no cost | ✅ fixed slug + seed per task, `solution` only in tutorial rooms, free hints; admin "Tutorial questions" card (gameplay.md "Tutorial") |

---
## Phase 11 — Bank design  ✅
The bank is the most important place in the game: realistic interiors and a realistic vault, built from the House Pack (Quaternius, CC0) plus procedural pieces the pack lacks. Bank 1 is finished first as a showcase and reviewed, then the kit rolls out to Banks 2–5. Art is derived from the layout, so it never changes play; furniture with a collider goes through the shared layout so the server and the route tests see it.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 11.1 | Interior kit pipeline (`tools/city/build-interior.mjs` → `client/public/interior/`) | ~40 pieces built and previewed in `kit.html?set=interior`; size budget checked | ✅ 64 pieces, 26k triangles, 415 KB, life size, one material with night-glowing lamps; `InteriorKit` loader (tools/city/README.md "Interior furniture") |
| 11.2 | Furniture in the bank layout (piece, storey, x, z, yaw, solid) | solid pieces compile to colliders; every bank route/anchor test still passes | ✅ `furniture` in `BankLayout`, `placeFurniture`, `furniture` colliders, clearance tests, client art from the same placements; a first waiting area in Bank 1 (backend.md "Furniture") |
| 11.3 | Interior shell & materials (Bank 1) | marble lobby, wood/carpet offices, steel vault, door frames, skirting, ceiling lights; no grey boxes | ✅ room finishes, wainscoted walls, stone outside, ceiling panels, self-lit interiors (frontend.md "Bank interiors") |
| 11.4 | The vault (Bank 1) | round steel door (bolts, hinge, wheel) swings open on the last lock; deposit-box walls, cash carts, keypad console, alarm light | ✅ plus break-in animation per lock (wheel, bolts, sparks, sounds) and the opening swing (frontend.md "Bank interiors") |
| 11.5 | Lobby & teller hall (Bank 1) | glass-screened teller counter, queue stanchions, waiting area, columns, chandeliers, security room | ✅ teller screens, queue posts, waiting corner, columns, lift doors, back-wall ledgers, security room (frontend.md "Bank interiors") |
| 11.6 | Offices & upper storeys (Bank 1) | desks, shelves, bookshelves, lamps, meeting room, plants | ✅ open-plan office on storey 1, executive boardroom and lounge on storey 2 (frontend.md "Bank interiors") |
| 11.7 | Bank exterior (Bank 1) | grand entrance: columns, steps, double doors, name sign, ATM | ✅ pilasters, cornice, lintel, name plaque, doorstep, open doors, lanterns, ATM; glows at night (frontend.md "Bank interiors") |
| 11.8 | Bank 1 review gate | screenshots + walk-through approved by the user | ✅ approved as is (docs/review/bank-1.md) |
| 11.9 | Roll out to Banks 2–5 | each bank dressed, with a look by tier (modest → marble and gold) | ✅ rooms, furniture, fixtures, facade and vault fittings for every bank; stone by tier (sandstone → white marble); desks and pillars are furniture, not blocks (docs/review/banks-2-5.md) |
| 11.10 | Interior performance | detail only near/inside a bank; draw-call and triangle budget test in CI; 60 fps kept | ✅ `BankLod`, merged meshes, `bankBudget.test.ts`: one bank ≤ 50 draw calls and 80k triangles anywhere (worst today 39 / 59k; before: 100–200 calls per bank) |

---
## Roadmap after Phase 11 (from the pre-launch audit)
Phases 12–36 come from the pre-launch audit and the user's feedback on it (October 2026). The decisions behind them:
- **The game is violent by design, and stays that way.** Guns, shooting and kills are the core of the match. There is no non-violent, stun or arrest mode, now or later, and no feature may soften combat (no no-damage zones, no pause while solving).
- **Class size is 60+ (usually 100+).** The map stays sized for 100 players.
- **Chat and voice are out of scope for now**, including quick-chat and pings.
- **Identity:** Google sign-in (OpenID Connect).
- **Persistence:** PostgreSQL is the system of record for accounts, classes, attempts and content. The SQL sandboxes stay in-memory SQLite.
- **Learning analytics:** each question carries one RCSBE tag (Recall, Comprehend, Solve, Build, Evaluate), one Bloom level and a weight in marks. Every student has live RCSBE and Bloom profiles, drawn as radar charts for students and teachers (docs/RCBSE.md).

Phases 12–25 are **pre-launch**: they make the game safe to put in front of real classes and prove that it teaches. Phases 26–36 are **post-launch**: they take each GTA-style pillar to at least 8/10 and build the breakthrough features. Each phase still ends with an approval gate.

---
## Phase 12 — Known gaps  ✅
Items left over from Phases 7–9 (audit con 19).

| # | Subphase | Done when | Status |
|---|---|---|---|
| 12.1 | Office loose cash: small cash piles on bank office desks, picked up by walking over them like a bag, laid out again each round, amounts in settings | piles spawn, can be carried and banked, and their amounts are admin-editable | ✅ a pile on every other desk (`cashOnDesks`), `looseCashByTier` $1k–$4k a pile, never holds a round open, drawn as banded notes and left off the minimap (gameplay.md "Loose office cash") |
| 12.2 | Full-screen map (M): the whole city, banks with lock progress, safehouses, hospital, bounties, your position | opens and closes without pausing the world; tested on every map | ✅ `FullMapView` (north up, bank names with locks, hospital, wanted, bags, you, a legend); mute moved from M to N; marker drawing shared with the minimap (frontend.md "Full-screen map") |
| 12.3 | Cars hurt people: run-over damage from speed and car mass, the kill credited to the driver, no damage below a speed floor | a test shows a fast car kills and a slow nudge does not; the numbers are settings | ✅ `RunOverRule` + `VehicleSettings.runOver` and a `mass` per kind; a full-speed sedan does 105, a nudge 0; the driver gets the kill (gameplay.md "Running people over") |
| 12.4 | Admin editing for the city, day/night, vehicle, heist and tutorial settings (cards on the Settings page) | each settings key is editable, validated and hot-reloaded into a running match | ✅ heist, vehicles, day/night and city cards (generic `SectionCard`); matches re-read them each round and send clients a `world` message; the city rides in the map id and applies to new matches (admin.md "Gameplay settings reach a running match") |
| 12.5 | Admin-editable reward icons (an `icon` field per reward plus a picker; the client map moves out of code) | changing an icon in the admin changes it in the game | ✅ `rewardIcons` settings (an id from the bundled library per reward, `vault` for all locks); an icon picker card; the client follows the `world` message (frontend.md "Reward icons") |

---
## Phase 13 — Identity and persistence (Google sign-in, PostgreSQL)  ✅
Fixes audit cons 1 and 3: who is playing, and records that last.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 13.1 | Decision record: Google OpenID Connect (authorization code with PKCE, server-side), PostgreSQL for persistence; options weighed and rejected | `docs/identity.md` written and approved | ✅ written (flow, tickets, options weighed, storage split); approval given by the owner's "go through all phases" |
| 13.2 | PostgreSQL in dev (compose), a migration tool, a test database for CI | `npm run db:migrate` builds an empty database; CI runs against it | ✅ `server/src/pg` (PgDatabase, advisory-locked append-only migrations), `scripts/pg-dev.mjs` private cluster, CI service container, PostgreSQL tests skip with a warning when none is reachable |
| 13.3 | Move admin content (questions, versions, settings, pools, audit, users) from the SQLite file to PostgreSQL behind the existing repositories | every repository contract test passes on both; a one-shot import from `dev.db` works | ✅ async stores for questions, users, sessions, audit, pools and settings with SQLite and PostgreSQL versions under shared contract tests; the whole admin runs on PostgreSQL (`DATABASE_URL`); the game reads a refreshed local snapshot; `npm run db:import-sqlite` |
| 13.4 | Players table and repository (Google subject id, email, display name, school domain, created and last seen) | contract tests pass; no other personal data stored | ✅ `players` + `player_sessions` (migration 2), `PlayerRepository` with in-memory and PostgreSQL versions under one contract suite |
| 13.5 | Google sign-in on the server: login, callback, ID-token check, optional allow-list of school domains, sessions | sign-in works end to end against a test Google project; a bad or expired token is refused | ✅ authorization code + PKCE + state + nonce, ID token verified with `jose`, school-domain allow-list, signed flow cookie, player session cookie; tested against a fake Google (real Google needs the OAuth client in docs/inputs-needed.md #1) |
| 13.6 | Signed, short-lived game tickets: the game socket admits only a valid ticket, and the name comes from the account, not the URL | `?name=` is gone; a socket without a ticket is refused | ✅ join carries a signed one-use ticket (protocol 5); the name comes from the account; required in production, optional in development; one account = one player per match |
| 13.7 | Client main menu and sign-in screen (sign in, profile, play, tutorial, settings) | a new player reaches a match only through the menu | ✅ `entry.ts` shows the menu on a bare address (sign in with Google, play, tutorial, change name, download data, delete account, sign out); any `?param` still goes straight to the game for developers; production requires a ticket so the menu is the only way in |
| 13.8 | Display names: rules plus a word filter (configurable lists), teacher rename | an offensive name is refused; teachers can rename a student | ✅ `checkDisplayName` (length, characters, look-alike-proof word filter, allowed exceptions); word lists editable in Settings; players rename in the menu, staff rename from `/api/players` (audited) |
| 13.9 | Local dev and test sign-in bypass (dev builds only, never in production) | bots, tests and `?at=` debugging keep working without Google | ✅ unsigned joins work unless the server requires tickets (always in production); `DEV_LOGIN=1` adds a made-up-player sign-in for testing the signed flow, refused in production |
| 13.10 | Account deletion and data export for a player | deleting an account removes or anonymises every row that refers to it | ✅ `PersonalDataRegistry`: each store of player data registers an exporter and an eraser (account, audit trail today; attempts, profiles and rosters join in later phases); export and delete are in the menu |

---
## Phase 14 — Classroom mode  ✅
Fixes audit con 2. A teacher sets up a class in the admin. Students enter the class code and land in the same city and match.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 14.1 | Class model: name, code, owner teacher, city seed, banks in play, round length, player cap (60–200), status | create, read, update and archive tested; codes are unique and hard to guess | ✅ `classes` tables (migration 3), `ClassRepository` (in-memory + PostgreSQL, one contract suite), 6-character codes from an unambiguous alphabet, regenerate-code |
| 14.2 | Admin: class editor; pick which banks are open | a closed bank's vault cannot be worked, and its marker says "closed" | ✅ Classes page + editor (banks, seed, round length, cap 60–200); closed banks refuse locks, drop their loose cash, do not hold the round open, and show CLOSED on the minimap, full map and task menu |
| 14.3 | Admin: class question release, by bank lock, heal, gun and ammo, choosing existing questions or creating new ones and mapping them to the class | a class only ever receives questions mapped to it | ✅ per-usage question release (vault, heal, gun, ammo) with a tick table; "write a new question" links to the editor |
| 14.4 | Wire pools into `QuestionSelector` (the backlog's "game side of pools"): selection respects the class's mapping and tiers, with no repeats | tests prove nothing outside the class set is issued | ✅ `QuestionSelector` takes an allowed set (tiers widen only inside it; empty set = nothing); a class match passes the set with every task |
| 14.5 | Join by code: the student signs in, types the code, waits in a lobby, and the match starts on the teacher's word | 100 headless clients join one class and land in the same match | ✅ the menu's Join class (code → roster → waiting room → room), class-bound tickets, `GET /class/:id`; an integration test puts 100 ticketed sockets in one worker-thread match and turns away the 101st |
| 14.6 | One match per class: `MatchPool` and the lobby route by class code; many classes run side by side | two classes at once never see each other's players or questions | ✅ `ClassRooms`: one worker-thread match per class, its own port, city seed, question set and cap; a class ticket opens only its own room; rooms are never offered to open play |
| 14.7 | Teacher live controls: start, end round, next round, lock the room, kick, rename | each control works from the admin during a match | ✅ Room card: start the match, end round, next round, stop, lock to new students; remove or rename a student; edits to a running class apply at once (`refresh`); all audited |
| 14.8 | Class roster: everyone who joined, linked to their account, with round history | the roster lists students and their rounds | ✅ roster (joined, rename, remove) linked to accounts; each student's per-round results are available from the class results store (`forPlayer`) and shown in the rounds table |
| 14.9 | Class results stored (rounds, scores, awards) | a finished round can be reviewed later from the admin | ✅ `class_rounds` + `class_results` (migration 4); the room reports each round's standings and awards to the game server, which records them; the editor lists rounds and opens a table |

---
## Phase 15 — Learning analytics (RCSBE and Bloom, live radars)  ✅
Fixes audit con 4. Every question carries one RCSBE tag, one Bloom level and a weight in marks. Every attempt is recorded. Each student's RCSBE and Bloom profiles update live and are drawn as radar charts for the student and the teacher. Design: docs/RCBSE.md.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 15.1 | RCSBE design: docs/RCBSE.md (lens, Bloom mapping, earned/available rules, pooling, live updates, radars) | the doc and its open questions (§11) are answered and approved | ✅ the proposed defaults adopted as settings (RCBSE.md §11); the owner can change any of them in Settings |
| 15.2 | Attempt events: issued, run, submit (right or wrong, error kind), hint, lockout, switch, expiry, death, with player, class, question, seed, timings and a snapshot of the item's RCSBE tag, Bloom level and marks | every attempt in a match lands in PostgreSQL; the write path costs < 0.5 ms per tick | ✅ `AttemptSink` events + one item record per issued question (tags, marks, timings, hints, outcome); batched off the tick; verified end to end through a real room thread and PostgreSQL |
| 15.3 | Question metadata: `rcsbe` (exactly one of R/C/S/B/E), `bloom`, `marks` (default by tier) in the schema, versions, editor, import/export; the validator refuses missing or multiple tags | a question cannot be saved without them | ✅ `rcsbe` (exactly one), `bloom`, `marks` in the schema, versions, editor, CSV and JSON; missing, doubled or unknown tags are refused; legacy rows read as Solve/Apply |
| 15.4 | Tag all 150 questions (RCSBE, Bloom, marks); coverage report per tier, RCSBE dimension and Bloom level | 100% tagged; the report shows today's gap (all S) | ✅ all 150 tagged (Solve; Apply 104, Analyze 46); `questions:validate` prints coverage by dimension and Bloom level and the gap to the target |
| 15.5 | Earned/available rules (docs/RCBSE.md §6): hint penalty, abandon threshold, death, tutorial excluded; every threshold a setting | unit tests cover each row of the rule table | ✅ `scoreItem` (solved, hints with a floor, worked failures, idle drops, death, tutorial), every threshold a setting |
| 15.6 | `ProfileAggregator`: subscribes to the heist event bus; additive totals per student, scope (round, class, all-time), lens (RCSBE, Bloom) and dimension; pooled marks, never averaged percentages; a rebuild job from raw attempts | live totals equal a full rebuild on replayed logs | ✅ `ProfileAggregator` (additive, pooled marks); a test replays 40 items through the live path and compares with a rebuild |
| 15.7 | Remediation signal: the lowest dimension with enough evidence (≥ 3 items, ≥ 5 marks; settings); thin dimensions report "not enough data" | tested on edge cases (no data, ties, one item) | ✅ `remediation`: lowest axis with ≥3 items and ≥5 marks; thin axes are "not enough data", never 0 |
| 15.8 | Live push: a `profile` message to the student after each graded item; a live channel per class for teachers | student radar moves < 1 s, teacher's < 2 s after a submit | ✅ `profile` message to the student after each counted question (in memory first, then stored); the teacher's pages refresh every 3 s from the stored totals |
| 15.9 | Radar chart module (SVG, no library): axes, values, evidence; thin axes dashed; colour-blind safe; DOM and React wrappers | geometry tests pass; renders in game and admin | ✅ shared `radarModel` (axes, rings, thin axes, comparison layers), a DOM drawer for the game and a React one for the admin, colour-blind-safe palette with dashes |
| 15.10 | Student radars in game: RCSBE and Bloom; round-end card (round over all-time), profile page with drill-down to topics, a pulse on the axis that moved | a student watches their radar change during a match | ✅ P opens the profile (RCSBE and Bloom radars, the numbers in words, the weakest axis), pulses the axes that moved; a round-end card shows this round over all time |
| 15.11 | Teacher radars in admin: student page (with class average and target overlays), class page (class profile and a live grid of mini radars sorted by weakest dimension) | a teacher watches a live class profile during a match | ✅ class Learning page (class radars over the target, weakest-first grid of mini radars) and a student page (over the class, round by round, topics) |
| 15.12 | Class target profile and paper QA: the class editor shows the question set's shape (share of marks per dimension) over the target, and flags gaps | a class with no Comprehend items is flagged before play | ✅ the Paper tab compares the class's released questions with the target and lists what is missing or off |
| 15.13 | Teacher dashboard beyond radars: spread per dimension, trends per round, per-question item analysis | each view renders real data from a played class | ✅ spread per dimension, trend per round, per-question item analysis |
| 15.14 | Question-quality analytics in the admin: solve rate, median time, wrong-answer rate, how well it separates strong and weak students within its dimension | each question page shows them; outliers flagged | ✅ solve rate, wrong-first rate, median time, separation (top third minus bottom third, leaving the question out of each student's strength) and flags |
| 15.15 | CSV export (class, student, question, profile), compatible with the dimension-analysis sheet format | export opens in a spreadsheet and matches the sheet's columns | 🟨 CSV per class (profiles and questions) with formula-safe cells; the dimension-analysis sheet's exact columns need a sample from the owner |
| 15.16 | Topic mastery per student (feeds difficulty scaling in 16.7) | unit-tested and stable on replayed logs | ✅ `topicMastery`/`weakestTopics` pool marks per topic (shown per student; feeds 16.7) |
| 15.17 | Retention and aggregation rules (raw events kept N days, totals kept) | a job prunes on schedule and is tested | ✅ `RetentionJob` daily: raw events after 180 days, items after 730 (settings; 0 = keep), totals kept |
| 15.18 | Privacy of profiles: students see only their own; teachers only their classes; never on leaderboards | access tests pass | ✅ a student's profile goes only to their own player; teachers see only their classes (others get 403/404); never on leaderboards |

---
## Phase 16 — Teaching loop  ✅
Fixes audit cons 5 and 6: the game teaches as well as tests, and weaker students are never locked out. Combat stays as it is: help comes through hints, review and difficulty, never through protection from being shot.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 16.1 | Concept cards: one short explainer per topic (all topics across tiers 1–5), admin-editable | every topic has a card; cards are editable and versioned | ✅ 57 cards (one per topic used by any question) in `content/concepts/cards.json`, seeded by `db:seed`; Concepts page in the admin; every edit is a new version; `questions:validate` fails on a topic with no card |
| 16.2 | Post-round review: every question you saw, your last query, the model answer (after the round only) and the concept card | the review shows for every player; nothing leaks during the round | ✅ `ReviewKeeper` keeps each player's questions in memory and sends a `review` (their last query, the model answer, concept cards) only when the round ends; V opens it in game |
| 16.3 | Escalating hints: a free nudge, then the concept card, then paid hints (costs in settings) | hint ladder tested; costs are settings | ✅ free nudge → free concept card → the question's paid hints (`freeHintSteps` setting); only paid steps count against the profile |
| 16.4 | Syntax-error explainer: SQLite errors turned into plain-language advice | the common errors (unknown column, missing GROUP BY, ambiguous column…) are explained | ✅ `adviceFor`: 17 SQLite errors in plain words, checked against the real engine's messages; shown as a Tip under the error |
| 16.5 | Editor autocomplete from the challenge schema (tables, columns, keywords) | autocomplete offers only this challenge's names | ✅ keywords plus this question's tables and columns (bare and `table.column`), replaced on every new question |
| 16.6 | Tables sidebar that stays open while fighting (minimised pop-up keeps the schema in view) | schema visible with the pop-up minimised | ✅ the minimised bar lists every table with its columns |
| 16.7 | Skill-scaled difficulty: each student's question tier follows their mastery, with rewards and times scaled, so every student can earn a gun and crack some lock | a beginner can complete each reward type; a test covers the scaling | ✅ from the live profile: below 50% one tier easier, more time, smaller heals; below 25% two tiers; never for the tutorial; settings |
| 16.8 | Spaced repetition: weak topics come back in later rounds and daily contracts | resurfacing schedule tested against replayed data | ✅ the student's weakest topics (from stored items, updated live) are drawn from with a set chance (35%); daily contracts come with 26.5 |
| 16.9 | Practice mode: a separate solo SQL drill outside matches (no combat, no clock); matches themselves are unchanged | a student can practise any topic alone | ✅ menu → Practice SQL: pick a topic and tier, answer questions one after another (`/ws/practice`); no match, no rewards; counts toward the profile |
| 16.10 | Pre/post assessment: a short test before and after a unit; the gain shown per RCSBE dimension and Bloom level | the teacher can run both and see the gain on the radars | ✅ the class editor sets a pre- and post-test from the class's questions (no hints, one go each, same questions for all); students take them from the waiting room; answers count in their own scope; the Learning page's Gain tab shows class radars and each student's change per dimension |

---
## Phase 17 — Question types and content (filling R, C, B and E)  ✅
Today every question is Solve. This phase adds the question types that measure Recall, Comprehend, Build and Evaluate (docs/RCBSE.md §10). It also covers every Bloom level, the backlog's structural variants and dialect packs (audit con 20).

| # | Subphase | Done when | Status |
|---|---|---|---|
| 17.1 | Question-type framework: a question declares its type; the grader, pop-up, admin editor and validator handle each | adding a type needs no change outside its own module | ✅ seven kinds (write, fix, faster, write_db, choice, fill, brief): server handlers, sandbox plan/write modes, pop-up views, editor field, QA gate |
| 17.2 | **R** Quick recall: fill the missing keyword or clause; short multiple choice (fits ammo refills) | type built; 20 questions | ✅ 20 in kinds-recall.json (12 fill, 8 choice) |
| 17.3 | **C** Predict the output: given a query and tables, pick or build the result | type built; 15 questions | ✅ 15 in kinds-predict.json (fixed `list` tables, options shuffled per player) |
| 17.4 | **C** Explain the error: given a failing query and its error, pick the cause | type built; 10 questions | ✅ 10 in kinds-errors.json (the real sandbox error is shown) |
| 17.5 | **C** Read the plan: given `EXPLAIN QUERY PLAN`, say what is slow | type built; 10 questions | ✅ 10 in kinds-plans.json (the real `EXPLAIN QUERY PLAN` is shown) |
| 17.6 | **S** Fix the query: a broken query is given; the answer must produce the right result | type built; 10 questions | ✅ 10 in kinds-fix.json; QA fails a fix whose broken query already passes |
| 17.7 | **S** Make it faster: correct and under a cost (rows scanned or plan steps) | cost measured in the sandbox; 10 questions | ✅ 10 in kinds-faster.json; cost = `SCAN` steps in the plan; QA checks the reference is within it and the slow one is not |
| 17.8 | **S** Write to a scratch database (`CREATE`/`INSERT`/`UPDATE`), graded by the resulting state | the writable sandbox keeps the safety limits; 10 questions | ✅ 10 in kinds-write.json; INSERT/UPDATE/DELETE/CREATE only, then read-only checks |
| 17.9 | **E** Choose and defend: two or three working queries under a stated constraint; marks mostly in the structured reasons | type built; 15 questions | ✅ 15 in kinds-defend.json; 1 mark for the pick, 2 for the reason, pass at 60% |
| 17.10 | **B** Open brief: the student sets the goal and the done-condition, writes the queries and states how they know it worked; between rounds (heist planning) | briefs submitted from the game | ✅ `brief:plan` from the round-results card (signed-in players), 8 brief questions in kinds-briefs.json, stored in `brief_submissions`; `taskKinds` keeps briefs out of in-round tasks |
| 17.11 | Rubric review queue in the admin for Build (and free-text Evaluate): rubrics per brief, batch marking, marks flow into profiles | a teacher marks 30 briefs and profiles update | ✅ admin "Briefs to mark": per-criterion marks, Save and next, re-marks; marks go into the profile and are audited (a teacher marking 30 is covered by the same flow, tested on 2) |
| 17.12 | Structural variants: table and column renames, story-theme swaps (designed in questions.md) | one question renders under two themes with the same grading | ✅ `themes` on a question; 46 bank questions render as a casino too, same grading (QA runs 100 seeds across both) |
| 17.13 | Coverage: new content until every tier has every RCSBE dimension and every Bloom level | the coverage report shows no empty cell | ✅ 10 questions in kinds-coverage.json; the QA gate prints the tier grid and fails on an empty cell (none left: 268 questions) |
| 17.14 | Dialect packs: PostgreSQL and MySQL notes and per-dialect cheat-sheets; quirks flagged per question | a class can pick a dialect pack; the pop-up shows its notes | ✅ PostgreSQL and MySQL packs (12 quirks each, editable in Settings); class setting `dialect`; quirks found in each question's SQL; notes and cheat-sheet in the pop-up |

---
## Phase 18 — Security hardening  🟨
Audit con 9 plus the old "rate limits" and "anti-cheat" todo items.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 18.1 | Socket origin allow-list; lobby CORS limited to the game's own origins | requests from another origin are refused | ✅ `OriginPolicy` (`GAME_ORIGINS`, own origin, localhost in dev) on every socket upgrade and on the lobby and class-status reads; CORS echoes the allowed origin, never `*` |
| 18.2 | Rate limits on every message and route (game, challenge, lobby, admin, auth), with tests | each limit has a test that exceeds it | ✅ limits on sockets (connections per address, messages per connection), game HTTP, admin API and sign-in routes, plus the existing per-player ones; `RATE_LIMITS` overrides; every limit has an exceeding test (table in backend.md) |
| 18.3 | Anti-cheat: line-of-sight checks on hits, a speed envelope, fire-rate audit, impossible-action logging | cheat tests fail as expected; anomalies are logged | ✅ LOS re-check on every hit, speed envelope, per-gun fire-rate audit, lag-claim / input-flood / impossible-action / malformed logging via `AnomalyLog` (counts in /metrics); cheat tests in AntiCheat.test.ts |
| 18.4 | SQL sandbox fuzzing (hostile and oversized queries, resource bombs) in CI | the fuzzer runs nightly with no escapes | ✅ seeded fuzzer (6 families) in CI and nightly (10 000 cases); it found that a thread stuck in SQLite could not be stopped, so the sandbox now runs in killable child processes; 3 000 local cases, no escapes |
| 18.5 | Secrets management and a dependency audit in CI | no secret in the repo; audit failures block a merge | ✅ secret scan first in `npm run ci` (811 files, clean); `npm audit --audit-level=high` in the CI workflow (2 critical dev-tool advisories fixed); production refuses missing, short, placeholder or shared secrets |
| 18.6 | External penetration test and fixes | report received and every high or critical finding fixed | 🟨 **blocked on the owner**: the tester and staging are yours to choose and authorise (inputs-needed #14). The brief is ready in `docs/pentest-brief.md` |

---
## Phase 19 — Scale proof  🟨
Audit con 10 plus the old "100 and 200 player load test" todo item.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 19.1 | 100- and 200-client socket load test on production-like cloud hardware | tick p99 < 15 ms at 100, numbers in performance.md | 🟨 re-run locally on current code: 100 players p99 5.8 ms, 2.3 KB/s (target met); 200 noisy on one laptop. **Cloud run blocked** on machines from the owner (inputs-needed #15) |
| 19.2 | Grader stress: 100 simultaneous submits including heavy recursive queries | queue wait p95 recorded and within target | ✅ `grader:stress`: 100 simultaneous submits, 20 of them runaways: ordinary answers p95 4.7 s → 0.97 s after 19.3; without runaways 9 ms (performance.md) |
| 19.3 | Per-player grader limits (one job in flight, cooldown) | a flooding client cannot starve others | ✅ one grading job in flight per player (plus cooldowns and lockout); two-lane sandbox scheduling (150 ms first budget, slow lane ≤ half the processes) and ready spare processes; tests show a flood is turned away and others are not slowed |
| 19.4 | Several classes per server: capacity per core | sizing table in deployment.md | ✅ `npm run capacity`: ~20–50 ms CPU/s and ~70 MB per 100-player class; sizing table in deployment.md (4 classes per game core; confirm on cloud with 19.1) |
| 19.5 | Soak test (4 h) and reconnect chaos (drops, rejoin mid-heist) | no leak, no lost progress | ✅ `npm run soak`: 4 h of game time, 100 bots, 1 102 drops and rejoins, 0 lost progress, heap flat; signed-in players keep a seat for the round (gameplay.md); a second tab takes over |

---
## Phase 20 — Operations and deployment  🟨
Audit con 8 plus the old "logging, metrics, backups, containers, deploy" todo items.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 20.1 | Containers for the game server and admin; compose for local staging | `docker compose up` runs the full stack | ✅ `docker compose up --build` runs PostgreSQL, game server, admin and the game page, all healthy; seeded, bots joined and a challenge graded through it. Found and fixed: PostgreSQL JSONB scrambled question table order (migration 10) |
| 20.2 | Staging environment and a CI deploy to it | a merge to main deploys to staging | 🟨 built (Phase 38): every merge to `main` publishes the image to GHCR and deploys the `staging` overlay to Kubernetes with `deploy.yml`; tested end to end on a local cluster. **Switches on when the owner adds a cluster** and fills the `staging` GitHub environment (`KUBE_CONFIG`, `SITE_HOST`, `APP_ENV`), inputs-needed #10 |
| 20.3 | Managed PostgreSQL with nightly backups and a tested restore drill | restore drill documented and passed | 🟨 backup + restore drill built and passing locally (`npm run backup:pg`, tests, runbook in operations.md); **managed PostgreSQL, the nightly schedule and a production drill wait for the owner's cloud** |
| 20.4 | Structured logs, metrics dashboards, alerts (tick, players, grader queue, errors) | dashboards live; alerts fire in a test | ✅ JSON logs with redaction, Prometheus endpoint (protected in production), 6 alert rules (promtool tests pass; a real stop fired `GameServerDown`), Grafana dashboard via `--profile monitoring`. Alert delivery waits for an address (inputs-needed #10) |
| 20.5 | Client error reporting | a thrown error in the browser reaches the error log | ✅ `ErrorReporter` on every page → `POST /client-error` (origin-checked, validated, rate-limited, scrubbed of queries and tickets) → structured log + `heist_client_errors`; verified against the container |
| 20.6 | CDN for the client, TLS and WSS, domain | the game loads over HTTPS from the CDN | 🟨 built and verified locally over https/wss (Caddy, security headers, relay to worker matches, client works on https pages; `--profile tls`). **The public domain, certificates and CDN account are the owner's** (inputs-needed #10) |
| 20.7 | Release and rollback procedure | a rollback is rehearsed on staging | ✅ on Kubernetes (Phase 38): `deploy/k8s/deploy.sh` waits for every rollout and undoes all of them if one fails; rehearsed on minikube (a tag that could not be pulled went back by itself, lobby answering again in seconds); manual rollback by re-running Deploy with an older tag. Checklist in operations.md. A rehearsal on the real staging cluster is still to do once it exists |

---
## Phase 21 — Privacy and compliance  🟨
Required before student data flows: Google accounts, attempts and classes. The game stays violent, so it ships with a proper content rating and age gate rather than a softer mode.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 21.1 | Data map: every field stored, why and for how long | `docs/privacy.md` approved | ✅ `docs/privacy.md` lists every table and column with kind and retention; a test fails if the database and the map differ (and was shown to bite). Awaiting your approval of the content |
| 21.2 | Privacy policy and terms for schools and students (minors), reviewed for COPPA, GDPR and India's DPDP Act | published in the game and the admin | 🟨 draft Privacy Policy and Terms in `docs/legal/`, published in the game and admin with a draft banner (`npm run legal`). **Legal review is the owner's** (inputs-needed #11) |
| 21.3 | School consent flow (teacher or school admin accepts on the class's behalf) | a class cannot start without it | ✅ a class cannot start, and students cannot join it, until a teacher ticks every statement of the current terms; versioned, audited, enforced in the admin, the game server and the join route |
| 21.4 | Retention and deletion jobs tied to 15.10 and 13.10 | tested | ✅ `PrivacyRetention` (daily, audited with counts): unused accounts (365 d), archived classes (180 d), open briefs (730 d) via the same erase path as "delete my account"; the learning record has its own job; settings editable |
| 21.5 | Log audit: no personal data in logs or metrics | a scan of the logs finds none | ✅ logger masks emails/tokens/JWTs; browser reports scrubbed server-side (a real gap found and closed); `scripts/scan-logs.mjs` found no personal data in 52 live log lines across the stack |
| 21.6 | Data processing agreement template for schools | template ready | ✅ template ready: `docs/legal/dpa.md` (draft, brackets to fill, for review with #11) |
| 21.7 | Content rating for a violent game (IARC, giving PEGI/ESRB ratings) and an age gate at sign-in; the violence is stated plainly to schools at class creation | rating obtained; under-age accounts refused; the notice shows in the class editor | 🟨 age gate (once, birth year not kept; refusal stays), violence statement in the class terms, prepared IARC answers (`docs/legal/rating.md`). **Obtaining the rating is the owner's** (#12) |

---
## Phase 22 — Settings, accessibility and devices  🟨
Audit con 17.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 22.1 | In-game settings menu: sensitivity, invert, FOV, volume per channel, graphics quality | settings persist per account | ✅ `PlayerSettings` (zod, every value limited) saved in the browser at once and on the account (`player_settings`, newest wins, in the privacy export/erase); one panel (Controls / Sound / Graphics / Accessibility / Language) from the menu and in a match (O); FOV, look speed, invert, three volume channels, picture quality (auto ladder or fixed) apply live |
| 22.2 | Key remapping | every action remappable; conflicts flagged | ✅ 22 actions through `Bindings`; click a key, press the new one (mouse buttons too, up to 4 per action); Esc and browser keys refused; keys that do two things are marked; the pre-game hint shows the player's own keys |
| 22.3 | Accessibility: text size, colour-blind palettes, reduced motion, subtitles for sound cues | a WCAG-style check of the HUD and pop-up passes | ✅ text size 85–160 % (all CSS in rem); 4 palettes beyond the default, each checked for WCAG contrast and for staying distinguishable under red-green and blue-yellow colour-vision simulation; reduced motion (own choice or the device's); directional captions for shots, cars, alarms and vault sounds; `axe-core` finds no structural violations in the SQL pop-up, menu, HUD, settings panel and touch controls (it found two in the pop-up, fixed). Colour contrast is checked by the palette tests, since jsdom has no layout |
| 22.4 | Gamepad support | full play with a controller | ✅ `GamepadAdapter`: sticks with a circular dead zone, triggers fire/aim, buttons do the same actions as keys, guns cycle on the d-pad; dead zone and speed in settings. Tested with scripted pads; **a physical controller has not been tried** |
| 22.5 | Touch controls (tablets and touch Chromebooks) | full play by touch | ✅ `TouchControls`: stick, drag-to-look, 8 buttons, left-handed layout, shown on touch devices or by choice. Tested with synthetic pointer events; **a real touch screen has not been tried** |
| 22.6 | Real-device performance pass (3 low-end Chromebooks, integrated GPUs) | ≥ 60 fps target, 30 fps floor, numbers recorded | 🟨 procedure and results table ready (`docs/performance.md`, Phase 22.6); the automatic quality ladder and a fixed Low setting exist. **Needs the devices (#9)** |
| 22.7 | Localisation framework (UI strings out of code) and the first two languages | the UI switches language at runtime | ✅ `I18n` + typed English catalog (a key the code uses but the catalog lacks is a compile error); menu, age gate, settings, key names, captions and the pre-game hint use it; English plus a **Hindi draft** (partial; missing keys fall back to English per key). **A native speaker must review it and the owner confirm the languages (#8)**. The HUD, SQL pop-up and tutorial text still need converting |

---
## Phase 23 — Game test plan  🟨
Audit section "Pre-launch checklist" and the user's item 5.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 23.1 | Test strategy doc: levels, owners, entry/exit criteria, bug severity scale, triage process | `docs/testing.md` updated and approved | ✅ `docs/testing.md`: levels and when each runs, owners, merge/staging/school entry criteria, S1–S4 severity, triage steps. ("Approved" = the owner reads it.) |
| 23.2 | End-to-end browser tests: sign in, join class, solve, crack, carry, bank, round end, review | the suite runs in CI on every merge | 🟨 Playwright stack on a fresh PostgreSQL database (`e2e/stack.mjs`, `npm run e2e`, CI step) with 5 passing tests: dev sign-in; settings + language that survive a reload; a class joined with its code, waiting room, teacher starts, match, released tasks on offer, teacher ends the round; tutorial heal solved with the free solution (health rises); wrong answer refused, match still live. **Real bugs found and fixed:** settings panel under the menu; Join class blocked by CORS; the server dropped slow clients 5 s after connecting (now 20 s). **Not yet in the browser:** walking to a vault, carrying and banking (covered by server integration tests), review screen |
| 23.3 | Multiplayer integration tests with headless clients (class of 100, two classes at once) | runs nightly | ✅ existing tests cover 100 in one class (the 101st refused) and two classes isolated by ticket; new `ClassRooms.multiplayer.test.ts` runs **two full classes (200 headless students)** for 10 s and asserts nobody drops, snapshots keep flowing and each room's tick p95 < 15 ms; runs nightly (`nightly.yml`, `MULTIPLAYER=1`). Passed locally |
| 23.4 | Performance regression in CI (bundle, draw calls, triangles, tick) | a regression fails CI | ✅ bundle size (`npm run size`, every push); server tick p95 < 15 ms at 100 players on the bench map and the real city (`tickBudget.test.ts`, every push); draw calls and triangles for the tutorial yard and the city (`e2e/render-budget.spec.ts`, every merge) |
| 23.5 | Internal playtests (scripted sessions, observation notes, survey) | three sessions run, findings filed | 🟨 three scripted sessions, observer notes and a survey are ready (`docs/review/playtests.md`). **Needs people to run them** |
| 23.6 | Usability tests with students (think-aloud, first-time-user flow) | findings filed and triaged | 🟨 task script, measures and consent notes ready (`docs/review/playtests.md`). **Needs students, teachers and consent (#13)** |
| 23.7 | Bug bash and triage until no critical or high bugs remain open | zero open critical or high | 🟨 themed checklist and exit rule ready (`docs/review/playtests.md`); the browser tests already closed three real bugs. **Needs the session after 23.5–23.6** |

---
## Phase 24 — Classroom pilot  🟨
Proof that it is fun and that it teaches before launch.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 24.1 | Pilot plan: 2–3 schools, classes of 60+, pre/post test, survey, consent | plan approved | 🟨 plan written (`docs/review/pilot-plan.md`): questions, sessions, data, survey, interview, success criteria, safeguards. **For the owner to approve; schools needed (#13)** |
| 24.2 | Run the pilot (several sessions per class) | sessions held; data collected | ⛔ needs schools, teachers, consent (#13) |
| 24.3 | Pilot report: learning gain, fun, retention, bugs, teacher feedback | report in `docs/review/pilot.md` | ⛔ after 24.2 |
| 24.4 | Fix what the pilot found (critical and major) | each fix shipped and re-checked | ⛔ after 24.3 |

---
## Phase 25 — Launch checklist and release  🟨
The release gate. Every line is verified, not assumed.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 25.1 | Release checklist document (identity, classroom, analytics, teaching loop, security, scale, ops, privacy, accessibility, tests, pilot) | the checklist is approved | 🟨 `docs/release-checklist.md`, each row with the evidence that exists and what is still owed. **For the owner to approve** |
| 25.2 | Walk the checklist; every item evidenced (test, report or screenshot) | all items ticked with evidence | ⛔ the ⛔ rows in the checklist are owner-side (#1, #8–#15) |
| 25.3 | Production deploy | live | ⛔ outward-facing; waits for the owner's cloud and domain (#10) and an explicit go |
| 25.4 | Launch monitoring for the first two weeks (dashboards, on-call, daily triage) | two clean weeks or issues fixed | ⛔ after 25.3 (dashboards and alerts are ready) |
| 25.5 | First 30 days: tune tiers, times and rewards from real attempt data | a tuning report and settings changes | ⛔ after launch |

---
## Phase 26 — Progression and the meta-loop  🟨
Post-launch. Audit con 14 and "Rewards" and "Progression" in the GTA audit (target 8–9).

| # | Subphase | Done when | Status |
|---|---|---|---|
| 26.1 | XP and ranks from play and from learning (mastery counts more than kills) | XP rules in settings; ranks shown | ✅ `progression` settings (admin: XP by tier, first-try and hint adjustments, new-topic bonus, round XP with a per-round cap, rank names and thresholds); `ProgressKeeper` turns each solved question and each finished round into XP (never for the tutorial or pre/post tests); stored in `player_progress` (additive, in the data map, exported and erased with the account); the HUD shows rank, XP bar and "+N XP". One round of fighting at the cap is worth at most three mid-tier solves. End-to-end test on PostgreSQL |
| 26.2 | Skill tree by SQL topic, driven by mastery | tree shows locked and unlocked topics per student | ✅ 17 nodes over the question topics (a test checks every shipped topic is counted); a node is mastered at 70 % of marks over at least 3 counted questions, and opens when what it requires is mastered; the tree, thresholds and names are admin settings (validated: no loops, no unknown requirements). Sent to the student on joining and after each counted question; panel on **J** shows locked / open / mastered in words and marks, not colour alone |
| 26.3 | Cosmetics (masks, outfits, car paint) unlocked by mastery and rank, no loot boxes | unlocks work and show to others | ✅ 14 cosmetics (admin-editable catalog) each unlocked by a rank or by mastering a skill; none bought or random (a test checks every item names an earned condition). The server checks every choice against current progress and stores it (`player_loadout`, in the data map, exported and erased with the account); everyone is sent how everyone looks. Outfits recolour the shirt, masks sit on the head (4 shapes, both body types), car paint tints the car a player drives. Wardrobe panel on **U**; `character.html` previews looks. Tested end to end on PostgreSQL and in the browser |
| 26.4 | In-round streak bonus for consecutive correct answers (in gameplay.md, never built) | bonus paid; settings-driven | ✅ `heist.streak` (min run 3, $500 a step, cap $3,000, 0 switches it off): clean answers in a row pay carried cash from the third on, with a "Streak ×N: +$X" notice; a wrong submit or a death ends the run, a new round starts at zero, the tutorial pays nothing. Server-side, tested |
| 26.5 | Daily contracts (three short SQL jobs a day) and day streaks | contracts refresh daily; streak tracked | ✅ 11 contract templates (topic / tier / clean; admin-editable) dealt three a day, the same for a student on the same day and different between students; filled by finished questions (never the tutorial or tests), paying XP; day streak of consecutive days with a finished contract adds +10 % contract XP a day up to 7 days, and ends after a missed day. Stored in `player_contracts` / `player_streaks` (data map, export, erase; old days cleared after 30). Panel on **L**, toast when one is done |
| 26.6 | Weekly class leagues on mastery as well as cash | league table per class | ✅ per class and week (Monday–Sunday, UTC): points from marks earned (10 a mark), cash (1 a $1,000, **capped at 100 a week** so money alone cannot win) and rounds played (5 each), all admin-editable (`progression.league`); worked out from what is already recorded, nothing new stored. Teachers see it on the class page with a week picker; students in a class room see the top ten with learning and cash apart (**H**), sent on joining and after each round |
| 26.7 | Seasons: themed content, a free progression track | a season can be configured and run | ✅ `progression.seasons` (id, name, theme, first and last day, a track of XP steps each unlocking a cosmetic; overlaps refused). XP earned while a season runs also fills its track (`player_season_xp`, in the data map, exported and erased with the account); each step unlocks a themed cosmetic for good, even after the season ends; one example season (Autumn Heist, 4 steps, 4 cosmetics) ships. The track is in the wardrobe panel with days left. **Free only: nothing to buy, no paid track** |
| 26.8 | Share cards: the round's best query, time, haul and award as an image | a card can be saved and shared | ✅ after a round the review panel (**V**) shows a card drawn on the student's own screen: name, place, haul, kills, awards won, and their best query (highest tier solved, fastest) with its time. **Save image** downloads a PNG; **Share…** opens the device's share sheet where it exists. Nothing is uploaded or sent by the game; the model answer is never on it. `progression.share` lets an admin switch cards off or leave the query off. Needs a sign-in (the setting arrives with the player's progress) |
| 26.9 | Player profile page (rank, mastery, history, cosmetics) | profile shows real data | ✅ **My profile** on the menu: rank, XP bar and its split (learning / playing), day streak, the two mastery radars, topics mastered, the last 20 class rounds (place, haul, kills) and what is worn / unlocked. Built from the same records and functions the match uses (`GET /auth/player/profile`, the student's own only), checked against real data in an API test and in the browser. Sessions in the match show the same numbers live (rank bar, **J**, **U**, **L**, **H**) |

---
## Phase 27 — Squads and roles  🟨
Post-launch. Audit con 13. No chat (out of scope).

| # | Subphase | Done when | Status |
|---|---|---|---|
| 27.1 | Squads of 3–4 inside a class; shared vault progress and shared banked cash | squads score as one | ✅ per-class `squadMode` (off / teacher / self / auto) and `squadSize` (3 or 4), stored in `classes` and `class_squads` (data map, cascade-deleted). A squad's score is its members' banked cash, kills, vault locks opened and tasks solved added up; the scoreboard and the round end show the squad table. Vault progress was already shared by everyone in the match, so a lock any member opens counts for the squad too. Tested in the match, in the repositories and in the browser |
| 27.2 | Squad forming: teacher picks, self-pick, or auto-balance by mastery | all three ways work | ✅ **teacher:** a list per student on the class page (squad sizes and numbers checked); **self:** students pick or leave in the room (**G**), up to the size, and not after banking cash this round (so cash cannot be carried between squads); **auto:** "Balance by mastery" deals students out strongest-first in a snake, unknown scores counted as average, and stores the list. A teacher's edit reaches the running room at once |
| 27.3 | Roles (hacker, driver, enforcer, lookout) with small perks, tuned in settings | each role's perk works and is balanced in a playtest | 🟨 each role once per squad, picked in the squad panel; perks in `heist.roles`: **hacker** hints cost half, **driver** takes 40 % less damage in a car, **enforcer** takes 15 % less on foot, **lookout** sees rivals within 60 m on the minimap. All server-side and tested. **Balance needs a real playtest** (23.5) — the numbers are a first guess |
| 27.4 | Squad HUD: teammates on the minimap, their task and health | visible in play | ✅ a compact list under the minimap (name, role, health bar, what they are solving), squad-mates as teal discs on the minimap and the full map, the lookout's rivals as red triangles; positions, health and tasks sent to the squad once a second and to nobody else |
| 27.5 | Squad awards and squad leaderboard | shown at round end | ✅ squad table at round end and on the scoreboard (**hold B**), and four squad awards — Top Haul, Lock Breakers, Wolfpack, Brain Trust — each to the squad with the most (above zero; ties to the lower squad number). Also in the round's result record |

---
## Phase 28 — Game modes  🟨
Post-launch. Audit con 16.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 28.1 | Mode framework: a class picks a mode; rules as settings | modes switch without code changes | ✅ `modes` settings (admin-editable list: id, name, description, kind, any heist settings it changes, a limit on open banks, duel rules; validated — a `classic` mode must exist, changes must be real heist settings) and a **Game mode** picker on the class page. A class's mode is applied by the room: heist changes on top of the game's numbers (the teacher's own round length still wins), banks cut to the mode's limit. An admin-made mode works the same as the shipped ones, with no code change |
| 28.2 | Smash and Grab: a 5-minute round, one bank | playable end to end | ✅ a preset of the framework: 5-minute round, two locks per vault, 20 s overtime, a short join window and intermission, on the lowest bank the class has open. Tested in a room (round length, locks, banks) |
| 28.3 | SQL Quick Draw: 1v1 duel, the same question, the first correct answer wins the shot | playable end to end | ✅ a duel-kind mode: students queue and are paired (not straight back to the last opponent), get a countdown, then **the very same question and variant** (`shared` issuing, chosen from the class's released set, capped at tier 2, no hints); the first correct answer wins the draw — counted as a kill so it shows on the scoreboard and in the feed — and the loser's question is taken away; best of five; a quitter forfeits; the room plays its whole round (no early finish for want of vaults). The pop-up opens by itself for each draw. Tested in the match and with two browsers end to end |
| 28.4 | Classic heist (today's mode), with teacher-picked length | unchanged behaviour under the framework | ✅ `classic` changes nothing (a test compares the heist settings before and after), every bank the class has open, and the teacher's round length still decides |

---
## Phase 29 — Living city (world immersion)  ✅
Post-launch. GTA audit "World immersion" from 5 to 8–9.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 29.1 | Pedestrians: a cheap crowd (instanced, LOD), react to gunfire and flee | crowd at budget; reacts to shots | ✅ 300 people (setting `atmosphere.crowd`) strolling the sidewalk ring of every block, deterministic from the city, drawn in two instanced meshes (a body near, a plain box far; only those within 110 m are placed) — two draw calls however many there are, 36 triangles a person. Gunfire within 45 m sends them running away from it for 8 s, then back to strolling. Scenery only: not part of the game state, nothing can hurt them. Tested on the model (paths, pace, fleeing, range) and in the renderer (draw calls, triangles) |
| 29.2 | Traffic on the lanes, obeying junctions, reacting to crashes | traffic flows; server-owned and cheap | ✅ 24 self-driving cars (`vehicles.traffic`) on the right-hand lanes of the city's streets, driven by the server with the same physics as a player's car (so every client already shows them). They slow for the car or person ahead, stop at red lights (signals offset between junctions, green then all-red clearing), turn left or right or go on at junctions, turn round at the city's edge, stand still for 6 s after being hit, and are put back on the road if stuck out of sight. They only move while a player is within 180 m; a player who takes the wheel makes it an ordinary car. Tested in the real city: lanes, speed, spacing, lights, crashes, cost per tick |
| 29.3 | Bank guards (PvE) that patrol and respond to alarms | guards fight back; numbers in settings | ✅ Guards (`heist.guards`, per bank tier) are players driven through the normal input queue (`NpcDriver`), so walls, spread, fire rate and damage are the real rules: they patrol a beat, shoot what they see, hold the vault when an alarm sounds, take no seat in the room, come back after a kill and pay a bounty (`killBonus`). Tested in the real city |
| 29.4 | Police response: wanted level from alarms and kills, chases, roadblocks | escaping the police is a real challenge | ✅ Wanted stars (`heist.police`) from cracking a lock, killing a player, a guard or an officer; officers spawn out of sight 45–85 m away (one per star × `perStar`), keep to the streets, shoot on sight with a pistol, and from 4 stars set a two-officer roadblock ahead. Staying unseen for `escapeSeconds` drops a star; at none they leave. Dying, leaving or a new round clears the record; off in tutorial and duel rooms. The client shows the stars under the minimap (`PoliceStars`). Tested: crimes, spawn distance, chase and damage, escape, roadblock, off switches |
| 29.5 | Weather (rain, fog) and richer ambient sound | weather cycles; budgets kept | ✅ The match clock is cut into spells (`atmosphere.weather`: `spellMinutes`, `blendSeconds`, `weights`), each clear, fog, rain or storm, chosen from the map seed so every player sees the same sky and blends between spells (`weatherAt`, shared). The client pulls in and greys the fog and draws rain as one line-segment draw call that follows the camera (`WeatherFx`, `rainDrops` 900); a rain loop is added to the ambience and the wind rises with it. Never touches gameplay. `?weather=storm` pins it for testing. Tested: schedule, blending, fog, streak counts, audio |
| 29.6 | Shops and vendors: spend cash on armour, ammo and cosmetics | buying works and is server-checked | ✅ A shop counter stands beside every safehouse (anchor kind `shop`; press F). It sells body armour (`heist.shop`: +50 points, up to 100, soaks damage before health, lost on death) and a full reload of the held gun, for the cash you are *carrying* (banked cash is untouched), at prices in settings. The client only asks (`shop_buy`); the server checks alive, at a counter, the item is useful, the cash covers it. Window `ShopView`, armour bar under the minimap. Cosmetics are not sold: wardrobe unlocks stay earned with XP so they persist between matches, which a per-match cash purse cannot buy. Tested: counters, purchase, limits, refusals, reload, armour soaking |
| 29.7 | Car radio | stations play in cars | ✅ Three stations (names in `audio.radioNames`, volume `audio.radioVolume`) made by the synth like every other sound — no audio files, so nothing added to the download: Heist FM (driving minor pop), Query Hits (slow and low), Night Shift (fast and bright). Press R (rebindable action `radio`) in a car to step off → 1 → 2 → 3 → off; it plays only while you drive, on the ambience volume, and the dial keeps its place. Tested: tunes loop and differ, plays only at the wheel |
| 29.8 | Immersion review: re-score World immersion | scored ≥ 8 in a review with screenshots | ✅ [docs/review/immersion.md](review/immersion.md): 5 → 8 by the author's own assessment with four screenshots (clear, fog, rain, night storm) at 49–53 draw calls; gaps listed (not seen in motion, plain pedestrians, no police cars). The playtest-backed score is 36.1 |

---
## Phase 30 — Exploration and freedom  ✅
Post-launch. GTA audit "Exploration" (3) and "Freedom" (5) to 8–9.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 30.1 | Districts with their own look and landmarks | each district recognisable on sight and on the map | ✅ Five districts (`DEFAULT_DISTRICTS`: Financial District, Old Town, The Docks, Market Row, Campus Heights), each block belonging to the nearest spot on the grid. Each has its own facade family (metal glass downtown, brick in Old Town, …), one landmark tower (`citySettings.landmarkStoreys`, 12 storeys) and its own colour; the full map washes every block in its district colour and writes the district names and landmark names. Lot layout is untouched (districts are a layer added after the lots). Tested across seeds and sizes |
| 30.2 | Points of interest and hidden caches (found through SQL intel, see Phase 33) | caches spawn and pay out | ✅ Each round hides `heist.caches.count` (8) piles of cash on open ground (alley crossings and plazas, 60 m apart, new places each round). A cache is only sent to a player within `revealRange` (30 m) — or one that intel has revealed (`CacheSystem.reveal`, the hook Phase 33 uses) — and shows as a bag under a golden beam and a `?` on the minimap. Walking over it pays `amount` ($1,500) into carried cash, once, and removes it for everyone. All server-side; off in tutorial and duel rooms. Tested |
| 30.3 | Collectibles tied to SQL trivia | collectibles tracked per player | ✅ 24 data chips (`heist.collectibles`) stand in the same places every round of a city, shown only within 35 m as a glowing cyan card with a beam and a `?` on the minimap. Picking one up pays $250 into carried cash and reveals a piece of SQL trivia (24 cards in settings, so teachers can edit or add them). A signed-in student's finds are saved with their account (`player_collectibles`, migration 19, `CollectionStore` with Pg and in-memory versions under one contract test; listed in the privacy data map); a guest keeps theirs for the match. Press Y for the collection panel. Tested |
| 30.4 | Safehouse properties and upgrades bought with banked cash | upgrades persist and matter | ✅ Four safehouse upgrades (`heist.upgrades`; prices and effect per level are settings), bought at the shop counter with *banked* cash so each costs part of the round's score: Fast banking (banking time −15% a level), Armour locker (spawn with +20 armour a level), Hidden stash (keep 15% of carried cash a level when killed), Street intel (hidden caches and chips show from +12 m a level). Levels are kept per account (`player_upgrades`, migration 20, `UpgradeStore` with Pg and in-memory versions under one contract test, in the privacy data map); a guest has them for the match. Each effect is read by the system it changes. Tested |
| 30.5 | Map discovery (fog over unexplored districts) on the full-screen map | discovery persists per player | ✅ A district is explored the first time a student stands in it (the server checks every half second against the nearest block). The full map (M) keeps unexplored districts under a dark fog with only a `?` for a name and hides their landmark; banks, safehouses and other markers stay visible. A signed-in student's explored districts are kept with their account (same `player_collectibles` table, `district:` keys, listed in the privacy map); a guest explores afresh each match. Tested |
| 30.6 | Side activities: street races, deliveries, each with an SQL twist | two side activities playable | ✅ A job board stands in the open at the middle of every district (anchor `job_board`; `heist.jobs.boards` says which job each offers). **Delivery:** F takes a parcel to another district's board (≥120 m away) in 150 s. **Street race:** F in a car starts a lap through 4 street junctions in 100 s (checkpoints count only while driving; the nearest is always next). Both end with an SQL twist: arriving turns up a question (`job:delivery` tier 1–3, `job:race` tier 2–3, ordinary reward keys so teachers can retune the tiers) and only a correct answer pays ($3,000 / $4,500, settings); wrong answers can be retried until the clock ends. Death, running out of time or a new round fails the job. HUD timer, world beacon and map objective for the target. Tested |
| 30.7 | Approach choice in heists: stealth versus loud, each with its own payoff | both approaches can win | ✅ A toggle (X, badge on screen) picks how you break in (`heist.approach`). **Stealth:** you move 25% slower, and a lock cracked while no guard or officer can see you is *quiet*: no guard alarm, no police star, no flashing bank on anyone's map. A vault whose every lock was quiet is a **ghost job** and its loot is 30% bigger. **Loud** (default): the alarm rings and guards and police come, but each lock pays $500 to its cracker at once. Seen by a guard while going quiet, it turns loud. Both can win; the ghost route trades speed and risk for a bigger take. Tested |
| 30.8 | Review: re-score Exploration and Freedom | both ≥ 8 | ✅ [docs/review/exploration.md](review/exploration.md): Exploration 3 → 8 and Freedom 5 → 8 by the author's own assessment, with a fresh-join map (fog) and five district street views; the gaps are listed (district street life, one stealth rule, two job kinds). The playtest-backed score is 36.1 |

---
## Phase 31 — Missions and heist structure  ✅
Post-launch. GTA audit "Missions" from 3 to 8–9.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 31.1 | Three-act heists: setup (intel jobs), the heist, the getaway | a full three-act heist plays end to end | ✅ **Act 1, setup:** an intel terminal on the pavement outside every bank (anchor `intel_terminal`); F opens an SQL question (`intel:bank-N`, tier N−1 to N) and each correct answer is an intel point, up to 3 (`heist.acts`). **Act 2, the heist:** the vault's locks, as before; cracking one moves you to act 2. **Act 3, the getaway:** picking up the vault's cash starts it, and banking at a safehouse completes the heist. What intel does: 1 shows the bank's guards on your minimap, 2 makes the alarm fade twice as fast, 3 adds 10% to the vault's cash. A HUD line says which act you are in. The run ends if you die. Tested end to end (intel → locks → loot → bank) |
| 31.2 | Contract board with varied jobs (intel, sabotage, data theft, escort) | at least four contract types | ✅ Each district's contract board (F) now offers a choice (`heist.jobs.boards`; panel picks one, `job_take`): **delivery**, **street race** (30.6), **recon** (visit other banks' intel terminals, each leaves an intel point), **sabotage** (stay 5 s at a bank's vault console: its guards go blind for 60 s), **data theft** (8 s at a console: $6,000, but the police are told) and **escort** (a person follows you across the city; they are a seatless, killable NPC and if they die the contract fails, with no bounty for the killer). Every kind ends in an SQL question on its own reward key (`job:<kind>`, tiers 2–4, retunable under reward tiers) and pays only on a correct answer. Tested: each kind, plus guard blindness |
| 31.3 | Getaway: police roadblocks placed by what your intel queries revealed | intel changes the getaway | ✅ On the getaway (act 3) the police guess where the cash is going — the nearest safehouse — and set their roadblock on that way (otherwise ahead of where you are running). With intel on the bank you robbed (`heist.police.intelRevealLevel`, 1) you are told where it is, as a red cross on your minimap; with full intel (`intelThinLevel`, 3) it is held by one officer instead of two. The roadblock leaves your map when the wanted level goes. Tested |
| 31.4 | Payout screen: the take split, bonuses, mastery gained | shown after every heist | ✅ A payout screen opens when a heist ends (`heist.payout`): banked in the bank, it lists the vault cash, the ghost bonus, the intel bonus, the loud-lock bonuses, anything else banked, and the total; a getaway that ends in death shows what was lost. Mastery XP is earned too (40 per bank tier, +25 for a ghost job) and added to the student's XP through the progress keeper (`heist_complete` event). The server builds every number. Tested |
| 31.5 | Review: re-score Missions | ≥ 8 | ✅ [docs/review/missions.md](review/missions.md): Missions 3 → 8 by the author's own assessment, with a screenshot of the act line, a contract in progress, the contract board and the payout screen (a dev-only `missions.html` preview). The gaps are listed (intel is one question, contracts repeat, not played through). The playtest-backed score is 36.1 |

---
## Phase 32 — Story and characters  ✅
Post-launch. GTA audit "Story" from 1 to 8–9.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 32.1 | Story bible: the city, the crew, a fixer per bank, the arc across tiers | approved | 🟨 [docs/story.md](story.md) is written (the premise, five fixers, the antagonist, the arc across the tiers, how a chain plays, rules for the words) and its data is in the `story` settings with defaults for all five chains, ten scenes, barks and question frames, editable in admin → Settings → Story. Waiting for the owner's approval of the story itself |
| 32.2 | Story missions (solo or co-op), one chain per bank | five chains playable | ✅ One chain of three steps per bank (briefing: intel on the bank; favour: a contract of the kind that suits the fixer; heist: crack and bank the vault), each chain opening the next. It follows the match's events (`intel_gained`, `job_done`, `heist_complete`), so nothing else changed. Finishing a chain pays cash and XP (`chain_complete`) and gives a page of evidence. A student's place is kept with their account (`player_story`, migration 21, `StoryStore` with Pg and in-memory versions under one contract test, in the privacy map); squad-mates near a finished heist share its credit, so a chain can be done alone or together. The journal (I) lists the chains, the step to do now and the pages. Tested |
| 32.3 | In-engine cut-scenes and character barks (text) | scenes play and can be skipped | ✅ A text scene plays when a chain opens (two or three lines in the fixer's voice, over the game, which keeps running) and another when it ends; Next (or Enter) shows the next line, Skip (or Escape) ends it, and scenes waiting behind one play after it. Each scene is shown once a match. Fixers also say a short line at eight moments (intel gained, a lock cracked, the vault open, the getaway, the heist done, a lost getaway, the police close in, a contract done), spaced at least 8 s apart, from a bank's own lines or the shared ones. All of it is in the `story` settings (`scenes`, `barks`). Tested: scenes once, in order, skippable; barks spaced, in the fixer's name, with fallbacks |
| 32.4 | Question stories rewritten to follow the arc | stories match the chain they appear in | 🟨 Every question of a story reward now sits under one line from the crew (`story.frames`, found by reward key from the most specific: `vault:bank-3`, then `vault`; vault locks, intel jobs and contracts have one), so a question asked for Inez says so, and the client shows it above the task. The question bodies themselves (the 268 situations in the question bank) are not rewritten: that is a content job, listed for the owner in `docs/inputs-needed.md` |
| 32.5 | Review: re-score Story | ≥ 8 | ✅ [docs/review/story.md](review/story.md): Story 1 → 8 by the author's own assessment, with a screenshot of the journal, a scene, a bark and a framed question (a dev-only `story.html` preview). The gaps are listed (first-draft words, question bodies not rewritten, the villain never appears, English only). The playtest-backed score is 36.1; 32.1 and 32.4 wait on the owner |

---
## Phase 33 — SQL in the world: queries as superpowers  ✅
Post-launch. Breakthrough feature 1 and GTA audit "SQL fit" from 4 to 8–9.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 33.1 | City database: live tables mirroring the world (guards, cameras, cash drops, wanted players, police) | tables update from the match state, cheaply | ✅ Eight tables mirror the world (`guards`, `cameras`, `cash_drops`, `wanted`, `police`, `banks`, `doors`, and the cops-only `trail` of Phase 34; the schema and what each column means are in `shared/src/config/cityDb.ts`). They are read from the match's own state when a query is asked for, never kept up to date every tick, so the cost is a few dozen rows per question (a full snapshot takes well under 5 ms) and the sandbox gets a throwaway copy that nothing a student writes can reach back from. Cameras are placed from the map, three to a bank. Tested |
| 33.2 | Intel queries: a correct query shows its rows on the minimap for a while | intel appears and expires | ✅ The city database terminal (T): pick a request, read its tables, write the SQL. The server runs the student's SQL and the request's own answer on the same snapshot and compares the rows (any right way of asking is accepted; the answer itself never leaves the server). A right query puts its x/z rows on the minimap as cyan rings, labelled by its next column, for `intelSeconds` (20 s for tier 1 up to 90 s for tier 5), only within `rangeMeters` (140) of you, at most `maxPins` (30); a wrong one shows nothing and gets a hint about the shape of the difference. Tested |
| 33.3 | Better queries give better intel (filters, joins, freshness) | quality scales the reward | ✅ Requests are tiered 1–5 by what the SQL needs: a plain `SELECT` (every guard), a filter (`WHERE amount > 5000`), a join with a label (which player the police are after), grouping and counting (the bank with the fewest guards). A higher tier keeps its intel on the map longer (`intelSeconds` by tier) and a joined query labels each ring with the name it found. The requests, their tier and their answers are data (admin → Settings → City database). Tested: lifetime grows with tier |
| 33.4 | Camera hacking and door control through queries | both usable in a heist | ✅ **Cameras:** a correct `UPDATE cameras SET enabled = 0 WHERE bank = …` switches that bank's cameras off for 45 s and blinds its guards (the same blindness as the sabotage contract). **Doors:** a correct `UPDATE doors SET locked = 0 WHERE bank = …` (tier 5, 150 s cooldown) has the door controller open the vault's *next* lock (counted like any lock: quiet, loud, police and all), so it is a hard alternative to a lock question, not a way past all of them. The write runs on a throwaway copy; the server compares the resulting table with the request's own and applies only the change the answer would. Tested |
| 33.5 | Anti-abuse: cooldowns, ranges, fairness tests | balance playtest passes | 🟨 Limits are in and tested: a try at most every 2 s and one query at a time, a cooldown per request (15 s intel, 90 s camera, 150 s door), a range, a pin cap, hostile SQL (`PRAGMA`, `ATTACH`, `load_extension`, two statements, `sqlite_master`) refused, a wrong answer gives nothing, the door hack is top tier with the longest wait. The *balance playtest* needs students and is for 36.1 |
| 33.6 | Review: re-score SQL fit | ≥ 8 | ✅ [docs/review/sql-fit.md](review/sql-fit.md): SQL fit 4 → 8 by the author's own assessment, with a screenshot of the terminal (a dev-only `citydb.html` preview: a right joined query, and a wrong UPDATE). The gaps are listed (set requests, alike requests, positions only, balance untested, not seen in play). The playtest-backed score is 36.1 |

---
## Phase 34 — Breakthrough features  ✅
Post-launch. Audit section "Breakthrough features" 2–8.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 34.1 | Cops and robbers: police team queries logs to track the robbers | playable mode | ✅ A mode a class can pick (`cops-and-robbers`, in the modes settings). Every fourth player to join is a cop (`heist.copsRobbers.copEvery`): armed with a pistol and 50 armour on every life, kept out of vaults, safehouses, intel and jobs, and scored for each robber put down (+$5,000 `arrestPoints`) and for cash they recover (it goes straight into their score). The robbers' positions are logged every 5 s into a `trail` table that only cops can see, and cops track robbers with three requests that need real SQL (`WHERE age_s <= 20`, a filter on cash with names, and each robber's latest row with a correlated subquery); the answers show on the cop's map for a while like any intel. The AI police and the bank guards are off in this mode. A COP / ROBBER badge says which side you are. Tested |
| 34.2 | Co-op split queries: a tier-5 vault needs a three-part CTE, one part per squad member | parts join and grade together | ✅ A squad (3–4 students) faces one query in three parts, one for each member (city database terminal, T, under "Co-op"; defaults for banks 4 and 5, in `cityDb.splits`): the body of a CTE counting guards per bank, the body of a CTE counting working cameras per bank, and the final SELECT that joins them. Each part is graded on its own (the join on top of the *right* two CTEs, so a member is right whatever the others write), a member may hold one part, and the parts may come in any order within 5 minutes. When all three are in, the assembled `WITH … AS (…), … AS (…) SELECT …` is graded as a whole; if it is right the squad's next vault lock opens and each member is paid $3,000. The squad sees which parts are done and by whom. The answers never leave the server. **Not yet required:** it is an alternative to the lock question, not the only way into a tier-5 vault, so a student with no squad can still finish it. Tested |
| 34.3 | Fix the inside man's query mid-heist (uses 17.1) | appears in heists | ✅ After you crack a lock (not the last), the inside man rings (`heist.insideMan`: 60% of the time, one call at a time) with a line and asks you to fix his broken query: a question of the `fix` kind (`taskKinds.inside`, tiers matching the bank) opens at once on reward key `inside:bank-N`, and you have 90 s. Fixed, his tip is worth $2,000 and that bank's guards stand down (alarm over); ignored, he hangs up and nothing is paid. Only a live call for that bank can be answered. Tested |
| 34.4 | Optimisation leaderboards (rows scanned, query length) | per class and global | ✅ When a signed-in student solves a *write* question, the server prices the query: its plan (from `EXPLAIN QUERY PLAN`) against the row counts of the tables gives an **estimate of rows scanned** (a full `SCAN` costs the table, a `SEARCH` an index lookup; SQLite does not say how many rows it read, so this is an estimate and is called one), and its **length** (without comments or spare whitespace). The student's leanest query per question is kept (`query_records`, migration 22, `LeaderboardStore` with Pg and in-memory versions under one contract test; only numbers, never the query, in the privacy map), ranked by rows scanned then length. After each solve they get a toast ("#2 of 9 · about 40 rows, 50 chars", "New best!") and the Z panel shows the top five of their class and of everyone. Tutorial, assessment and unsigned play do not count. Tested |
| 34.5 | Teacher heist builder: a story plus a question chain makes a custom heist; shareable | a teacher builds and shares one | ✅ Admin → My heists: a teacher writes a short story (lines said by named speakers) and picks one to five questions by slug, for one bank; each lock of that vault then asks the next question in order, with the round length they chose. Saved in `custom_heists` (migration 23, `CustomHeistRepository` with Pg and in-memory versions under one contract test; in the privacy map), each with an 8-character **share code**: another teacher types it under "Copy a heist by share code" and gets a copy of their own (their later edits do not reach the original). A class plays one by taking it as its game mode (`custom-<id>`, listed in the class editor as "My heist: …"); students see its story as a scene when they join. A teacher sees and edits only their own; an admin any. Every slug is checked to exist when it is saved. The question and its data are the same for the whole class (a fixed seed, as in the tutorial), so a teacher can walk through the answer. Tested |
| 34.6 | Async ghost heists: replay a top player's heist as a ghost to beat | ghost replays work | ✅ From a student's first move on a bank (intel or a cracked lock) the server notes where they stand each second (up to ten minutes); a heist that ends in the bank is kept as their run if it is their fastest there (`ghost_heists`, migration 24, `GhostStore` with Pg and in-memory versions under one contract test; only numbers and a display name, in the privacy map). The fastest run on each bank is the ghost: the moment the next student begins on that bank it is sent to them and replayed beside them — a translucent figure in the world and a white ring on the minimap — from that instant, and when they finish they are told whether they beat it ("You beat Ana's ghost by 12 s", or "New ghost record!"). A guest can race the ghost but not set one; a run that ends in death, or under five seconds, is not kept. Tested |
| 34.7 | Localised stories, bank names and currencies per country (uses 22.7) | two countries' themes ship | ✅ Three themes ship (`DEFAULT_COUNTRY_THEMES`): the default (`$`), **India** (`₹`, lakh grouping — ₹15,00,000 — and local bank names and cast: Gram Sahakari Bank, Mumbai Capital, Meera, Isha, Mohan Vyas…) and **United Kingdom** (`£`, High Street Savings, Thames Capital, Maisie, Imogen…). A student picks one under Settings → Language ("Country look"; kept with their settings and account). A theme changes only what is shown, never a number: the HUD purse, payout, shop, jobs, acts, toasts, the map's bank names and all the story text (journal, scenes, barks, the crew's line on a question) are written through it. **Not themed:** the bank signs drawn on the buildings in the 3D world, district and landmark names, and the questions' own text. The story is still English; a Hindi translation of it is an owner item (22.7 gave the interface a Hindi switch). Tested |

---
## Phase 35 — Polish  🟨
Post-launch. Minor items from the audit.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 35.1 | Kill-cam showing the killer's view and how long their last query took | plays on death | ✅ |
| 35.2 | Round replay (server-recorded) for teachers | a round can be replayed | ✅ |
| 35.3 | Small UX fixes from pilot and launch feedback | backlog emptied | ⛔ there is no pilot or launch feedback yet (no `TODO`/`FIXME` is left in the code either). Feedback is triaged into `docs/review/findings.md` by the rules in `docs/review/playtests.md`; fix it here when it arrives |

---
## Phase 36 — GTA scorecard gate  🟨
Post-launch. A review proving every pillar is at least 8/10.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 36.1 | Re-score all eight pillars (immersion, exploration, missions, story, progression, freedom, rewards, SQL fit) with playtest evidence | every pillar ≥ 8 | 🟨 the form is ready: `docs/review/scorecard.md` (scoring rule, a survey question and evidence per pillar, the score sheet). It needs the playtest sessions and the pilot (inputs-needed #13) |
| 36.2 | Fix any pillar under 8 | re-scored ≥ 8 | ⛔ after 36.1 |

---
## Phase 37 — Cheat code (owner's skip)  ✅
Requested by the owner. A secret key combination opens a small prompt; typing the cheat code solves and passes whatever question is open. **Both the code and the combination are settings, never in source.** Because the game's rule is "the server decides grading" (CLAUDE.md rule 4), the code is checked on the server, never in the client.

Design decisions (defaults, change them in the settings):
- **The code is stored hashed** (scrypt, like passwords) in settings and set from the admin page; it is never sent to a client and never written to logs or this repo. The owner's chosen code is entered in the admin UI, not committed.
- **The combination is only a trigger** for the prompt (a chord such as Ctrl+Shift+K). It is sent to clients with the settings; the protection is the code, not the chord.
- **Off by default**, and off in production unless the owner turns it on. A scope setting says where it works: `off`, `dev` (local/staging), `tutorial`, `rooms` (named class ids), `all`.
- **It passes the question for play, not for learning.** The in-game reward is paid (configurable) but it earns no XP, no mastery marks, no streak, no contract progress, no leaderboard or ghost entry, and counts in analytics as outcome `cheat`, never as solved. Otherwise a classroom's reports would lie.
- Every use is audited (who, which question, when), rate-limited, and locked out after repeated wrong codes.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 37.1 | `cheat` settings section: enabled, scope, code (hashed on save), combination, pay-reward on/off, max uses per player per round; admin card with a "set new code" field that never shows the old one | settings validated, code stored only as a hash, admin card tested | ✅ `cheat` settings (scope off/dev/tutorial/rooms/all, class ids, combo of 2–3 keys, pay-reward, passes per round, lockout); admin-only card on Settings; the code is write-only (`newCode`), hashed with scrypt (`server/src/security/CodeHash.ts`), never returned, never in the audit trail; a planted `codeHash` is ignored; the cheat cannot be switched on without a code |
| 37.2 | Server: `cheat { ref, code }` message answered by the same path a correct answer takes (reward applied once), constant-time check, scope check, per-player rate limit and lockout, anomaly log on wrong codes | right code passes the open question; wrong code, off, wrong scope, tutorial-excluded and locked-out cases all refused; tested | ✅ `cheat { ref, challengeId, code }` → `challenge_cheat`; `CheatGate` (scope, per-player lockout, match-wide lockout against reconnect brute force, 1 s between tries, per-round limit; scrypt verify); `ChallengeService.pass` ends the question as outcome `cheat`; the reward is paid by the usual rule (or not, `payReward`); no `task_solved`, no streak; duels refused; wrong codes raise a `bad_cheat_code` anomaly without the code; real-stack test on a vault lock |
| 37.3 | Keep the books honest: outcome `cheat` in attempts and review; no XP, mastery, streak, contracts, leaderboard, ghost, story-progress-by-skill, kill-cam "last answer" time | a test per system shows a cheated answer changes none of them | ✅ outcome `cheat` is never counted: no XP, no marks or mastery, no contract progress, no leaderboard (`OptimisationSink` needs `solved`), shown in the review as "Passed with the cheat code"; no `task_solved` so no streak, no kill-cam time. A `CheatLedger` marks whoever cheated for the rest of the round: they get no heist-mastery XP, no story-chain XP, no round XP (the round table carries `cheated`), no ghost record. **Not covered:** the cash itself still counts in the round table and the weekly league's cash points (capped); the replay shows each cheat to the teacher, and 37.5 adds a per-class use list |
| 37.4 | Client: chord support in player key settings (a new `cheat` action that takes two or three keys), a small prompt that opens on the chord, hidden when the feature is off or out of scope | chord opens the prompt only when allowed; remappable; no hint of it in menus when off | ✅ the combination is an admin setting (the owner's wording: "configurable"), not a per-player key, so it is not in the key settings or any menu. The server sends `cheat_info {combo}` on joining only where a pass can work; the client's `ChordWatcher` (capture phase, so the editor cannot swallow it) opens a password-type prompt, and only while a question is open. The prompt sends `cheat` through `ChallengeApi.cheat`; a pass closes the question as "Passed with the cheat code". Typed keys never reach the game. Tests: chord, prompt, controller, API adapter, server |
| 37.5 | Audit trail and admin view (uses per class and student), `docs/privacy.md`, `docs/api-protocol.md`, `docs/rules.md` exception note, release-checklist row "cheat code off or scoped" | docs updated, checklist row added, data-map test passes | ✅ every use is an attempt record with outcome `cheat` (class, student, question, round, time), listed to the class's teacher at `GET /classes/:id/cheats` and on the Learning → Questions tab, and shown in the replay; docs: `privacy.md`, `rules.md` §2.4 note, `api-protocol.md`, `admin.md`, `release-checklist.md` row |
| 37.6 | Review: security pass on the message (replay, brute force, logging), and a full CI run | no code appears in logs or snapshots; CI green | ✅ reviewed: the code is only ever a scrypt hash (settings, admin GET/PUT redacted, audit trail redacted, no settings dump path, a planted hash ignored); `timingSafeEqual`; per-player, match-wide and in-flight limits so reconnecting or a crowd cannot brute-force or tie up the CPU; a test spies on stdout/stderr and checks the typed code and the real code are in no log line, attempt record, replay or anomaly count; the code is in no file of the repo. **Still the owner's to do:** the code was shared in chat, so set a fresh one from the admin page before any public launch (release-checklist row) |

---
## Phase 38 — Kubernetes from one GHCR image  🟨
Requested by the owner (2026-12-10): production is built only as images in GitHub Container Registry and runs on a Kubernetes cluster from them. Replaces the single-host Compose/SSH staging of 20.2/20.7. On 2026-12-11 the owner asked for one image for everything (38.8).

| # | Subphase | Done when | Status |
|---|---|---|---|
| 38.1 | Production code fixes for containers: admin honours `TRUST_PROXY`; sandbox pool sized by `SANDBOX_PROCESSES`/`SANDBOX_SPARES`; clean shutdown on SIGTERM (players told "Server restarting", close 1012); wait for PostgreSQL at start; security headers from the services; seed reloads the game; two admin replicas on an empty database | each with a test | ✅ eight commits, each with its test; the database wait and the replica race were found by deploying |
| 38.2 | Hardened image: production packages only, `tini`, numeric non-root user, read-only root, legal pages included, multi-arch build without emulating Vite | every part runs with `--read-only --cap-drop ALL` and stops cleanly | ✅ `scripts/smoke-image.sh` passed for server, admin and client (three images, nginx for the page), and again for server, admin and web from the one image (38.8) |
| 38.3 | CI publishes `ghcr.io/jacobian01/sql-heist-city` for amd64 and arm64 with provenance and SBOM, after verify and a smoke test of every part; tags `sha-<commit>`, branch, version | the image pullable from GHCR | ✅ published by CI run 48635438833 (2026-12-11, commit 3f073a0): one manifest list for `linux/amd64` + `linux/arm64` with provenance and SBOM, tagged `sha-3f073a0…` and `main`, after verify and the smoke test of server, admin and web. The package is public: pulled with no credentials (registry API and a cluster node). The three-image version was published by run 48590907650 the day before |
| 38.4 | Kustomize manifests: base, postgres/backup/tls components, local/staging/production overlays; "restricted" Pod Security; probes, PDBs, NetworkPolicies, Ingress routed like the Caddyfile | the local overlay runs and passes checks | ✅ on minikube: 268 questions seeded, admin sign-in across two replicas, three signed-in bots in a match through ingress-nginx (tick p99 3.1 ms, 1 KB/s per player), backup job, server-side dry run of staging and production |
| 38.5 | One-time cluster setup with a least-privilege `heist-deployer` account per namespace and a CI kubeconfig script; Let's Encrypt issuer | CI can deploy with only its namespace's rights | ✅ applied on minikube; the CI kubeconfig from `kubeconfig-for-ci.sh heist-staging` can manage `heist-staging` only (no other namespace, no namespaces, no other environment's secrets, no nodes). With it, `deploy.sh staging sha-3f073a0…` deployed the published image from GHCR (2026-12-11, 49 s): the node pulled it with no pull secret, all three parts rolled out, the seed ran, and the page (brotli), admin and lobby answer over HTTPS through the ingress |
| 38.6 | `deploy.yml`: main → staging, `v*` tag → production after approval, manual redeploy/rollback; secrets synced from `APP_ENV`; automatic rollback | a merge deploys to staging | 🟨 inert until the owner adds a cluster (inputs-needed #10); the deploy it runs (`deploy.sh` with the deployer's kubeconfig) is proven on minikube (38.5) |
| 38.7 | Docs: deployment.md (the image, cluster setup, secrets, environments, every env var), operations.md (staging, releases, rollback, backups and restore), launch plan | docs match what runs | ✅ updated for the one image (38.8) |
| 38.9 | One container (owner, 2026-12-11: the owner's platform takes an image and a port, nothing else): the image with no argument runs every part behind one port (`server/src/allInOne/`), SQLite and generated secrets in `/data`, content seeded at start, first admin printed once; the admin UI moved under `/admin`; the Google client pasted in the admin (Settings) instead of the environment | the image alone, started with no argument, serves the page, admin, sign-in and game on 8080 | ✅ live on the owner's platform (2026-12-13): page, admin, game server and a real Google sign-in work over https. Open: that platform erases `/data` on each deploy, so it needs a persistent volume before real classes. Local run passes (268 questions, admin sign-in, Google redirect from the saved client, game socket through `/at/<port>`, restart keeps data, secrets and admin, clean stop); found and fixed `/at/<own port>` answering 404 with `MATCH_WORKERS=0`, which also hit browsers on Kubernetes |
| 38.10 | Admin sign-in without logs (owner, 2026-12-13: the platform has no log page): `npm run admin:password` writes the email and a password hash to `server/src/allInOne/first-admin.json`, which the one-container mode applies | the admin signs in with a password that is in no log and not in the image | ✅ 2026-12-13: the owner signs in to the live admin with it; also used once to reset a locked-out account |
| 38.8 | One image for everything (owner, 2026-12-11): `ghcr.io/jacobian01/sql-heist-city` run as `server`, `admin`, `web` or `seed` (`scripts/container-entrypoint.sh`); the game page served by Node (`server/src/web/StaticSite.ts`, nginx's rules, brotli/gzip copies made at build) instead of nginx; Kubernetes, compose, CI, deploy scripts and docs use it | every part passes the smoke test from the one image and the local cluster runs on it | ✅ 2026-12-11: `scripts/smoke-image.sh` passes for server, admin and web (read-only, uid 1000, `heist health`, clean SIGTERM; the page and a brotli script for web); on minikube every Deployment and the seed job run `sql-heist-city:local-…` with their argument: the page through ingress-nginx (brotli assets, 404 for a missing asset, deep links), admin sign-in across two replicas with 268 questions, three signed-in bots joined and left (tick p99 2.2 ms); staging dry run as `heist-deployer` passes. Web pod: ~55 MiB, requests 64Mi, limit 192Mi |


---
## Phase 39 — Visual identity: a crime-city look for the game, a formal admin  🟦
Requested by the owner (2026-12-11): the whole game in a bold, sunlit, open-world crime style (inspired by the genre GTA V defined, not a copy of it: no Rockstar logo, lettering, place names or HUD layout), every mechanic unchanged; the admin panel kept apart in a formal, professional style. Look only: no rule, number or message changes. The accessibility palettes (22.3), "less motion" and the budgets (first load < 8 MB, 60 fps) still hold.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 39.1 | Look tokens (`client/src/ui/style/look.css`: surfaces, type, shape, motion) and a bundled display face (Oswald, OFL, 40 KB) on every game page | tokens load on the menu, game, practice and assessment pages | ✅ `look.css` loaded by `entry.ts` (and the UI preview pages); Oswald Latin + Latin-extended (for ₹), 40 KB, licence beside it; `look.test.ts` fails on any undefined `--gx-` token |
| 39.2 | Warmer default palette (sunset amber accent, cash green, coral danger) | palette tests (4.5:1 on the panel) pass | ✅ amber `#ffa31a`, cash green `#72d572`, coral `#ff5a4e`, warm white on `#0b0a0d`; every colour ≥ 4.5:1; a test holds `look.css`'s fallbacks equal to it (the page never sets the default) |
| 39.3 | Menu, sign-in and waiting room: sunset sky over a skyline, menu-list buttons | every menu screen uses the look | ✅ sign-in, signed-in, waiting room, practice and assessment share one sheet: a sunset sky, a far and a near skyline (drawn for the game, inline SVG), a dark card with an amber bar, menu-row buttons; 16 px side margins on a 375 px phone |
| 39.4 | Settings, profile, skills, journal and share panels | every panel uses the look | ✅ settings, profile, round card, review, skills, wardrobe, league, journal, contracts, shop, payout and share: amber bar, display-face headings and tabs, one square button style for every panel button (most had none), palette tokens for journal and review borders |
| 39.5 | HUD: cash, health, weapons, timer, feed, prompts, scenes, results, badges | the HUD uses the look; no per-frame cost added | ✅ cash as big green figures straight on the city, a slanted health bar, display-face ammo, timer, prompts, results and tags, feed slips with coloured edges, a red-edged death screen; squad, duel and armour too. Entrance animations only, no blur or filters on the HUD, so nothing costs per frame |
| 39.6 | SQL pop-up: frame, type, buttons, tiles | the pop-up uses the look; editor colours unchanged | ✅ slides in from the right under an amber bar; display-face title, tier, timer, section labels and buttons (Submit amber on dark); square cards, tiles and menu; editor syntax colours untouched |
| 39.7 | Tutorial card and touch controls | both use the look | ✅ the tutorial card: amber edge, display-face step count and title, amber Play and invite buttons; touch: dark glass stick with an amber knob, display-face buttons. A stray bracket from the token swap (`touch.css` fire button) was caught and fixed, and `look.test.ts` now checks every sheet for balanced brackets |
| 39.8 | Minimap, full map and share card drawn in the look | canvas colours and type match | ✅ maps: warm greys, amber bank rings, labels in the display face (`MAP_FONT`); share card: near-black, amber band and stroke, display-face title, name, labels and figures, same overall height as before; it repaints once the face has loaded, so a first card never falls back |
| 39.9 | The city's light: warmer, longer golden hours; dusk bloom | `dayNight` tests pass; frame budget unchanged | ✅ warmer daylight, new keys at 16:00 and 17:30 for a long golden afternoon, an orange sunset and a pink-violet dusk at 19:20; bloom 0.26 by day, 0.8 at night. Same passes, so the same cost; a test pins the golden hour and a near-white noon |
| 39.10 | Admin: formal tokens and type (neutral slate, one blue accent, light and dark) | admin pages read as one product | ✅ neutral slate with one blue accent in place of the gold; light, dark and system themes share token names, and the system-dark block is the dark theme exactly (it had drifted, with duplicated lines). A test holds every text and status colour to WCAG AA 4.5:1 on each surface |
| 39.11 | Admin: grouped sidebar navigation that folds on a phone | every page reachable; tests pass | ✅ navy sidebar under Teaching, Content and System; on a phone it slides over the page from a menu button and closes when a page is picked. Ten pages checked at 375 px and 1280 px in both themes, no sideways scroll |
| 39.12 | Admin: page headers, tables, forms, badges, tabs, notices | every page uses them | ✅ one stylesheet for all pages: page header rule under the description, tables with sticky uppercase heads, hover rows and tabular figures, focus rings on every control, pill badges, underlined tabs (the duplicated tab rules are gone), fieldsets that scroll instead of widening the page |
| 39.13 | Docs: `frontend.md` "Visual identity", `admin.md` "Look", credits | docs match what runs | ✅ frontend.md gains a Visual identity section and correct sky, bloom and palette lines; admin.md gains a Look section and the toggle moves to the sidebar; credits.md lists Oswald (OFL 1.1) |
| 39.14 | Review: `npm run ci`, axe, phone and desktop checks of the game and admin | CI green; checked at 375 px and desktop | ✅ `npm run ci` green (PostgreSQL tests skip in a worktree); first load 3.5 MB of 8; game and all ten admin pages checked at 375 px and desktop; fixed on the way: the pop-up title on a phone and the health bar under the weapon slots; the admin bundle has no game font or tokens |

---
# GTA feel (Phases 40–47)
Requested by the owner (2026-12-13): keep the systems, rebuild how the body, cars, fights and street respond. One High version for everyone, aimed at a laptop from 2020 or newer with 8 GB of memory. The owner asked for all eight phases back to back, so there is no approval stop between them; a phase whose code is done is 🟨 until it has been played.

**Rules this changes:** basic actions are free of SQL (moving, driving, punching, stealing cars, and a weak starter pistol with one magazine). SQL still earns better guns, ammo, healing, vaults and hacks. Pedestrians can be knocked down, never killed. Nothing is copied from Rockstar: no logo, lettering, names, music or HUD layout. The school consent text and the rating answers must match before students play it.

**Budgets (to be confirmed by 40.1):** start within 8 MB and stream up to about 50 MB more; up to 500 draw calls and 1.5 M triangles; 30 fps floor on the minimum laptop. Server budgets are unchanged.

---
## Phase 40 — Body and camera  🟦
Walking, running, fighting and falling feel physical before anything is built on them.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 40.1 | Performance test on a typical student laptop (2020+, 8 GB) | frame rates recorded for a street, a bank and a firefight | ⛔ needs a typical student laptop from the owner |
| 40.2 | Background loading: the game starts on the first 8 MB, the rest streams | play starts before the extra assets arrive | ✅ `BackgroundLoads`: one at a time once you are in the match, retried; bank furniture today, the new art of phases 41–47 as it lands |
| 40.3 | Computer check before joining | a weak computer or software rendering is warned about, never blocked | ✅ `judgeComputer`: a note in the menu beside Practice; nobody is kept out |
| 40.4 | Camera and body presentation out of `main.ts` | same behaviour, own classes with tests | ✅ `OwnBody`, `CameraFeel`, `ChaseCamera` and `OwnCar`, each with tests |
| 40.5 | Free camera | the mouse circles the character without turning it | ✅ the mouse circles a standing player (`BodyFacing`) |
| 40.6 | Natural running: the body turns to where it runs; sprint in any direction | S runs toward the camera | ✅ the body turns and leans to where it runs, for you and everyone else; sprint works in every direction |
| 40.7 | Aiming stance: the body faces the crosshair | others see the same stance | ✅ `Flag.Aiming` (protocol 6) shows others the stance; the chest stays on the crosshair while the legs step sideways or back (`legsFor`) |
| 40.8 | Weight: turning, leaning, jump start and landing | starts, stops and landings read as physical | ✅ turning weight, lean and a landing animation; no separate jump start |
| 40.9 | Vaulting low walls and ledges | client and server agree under simulated lag | ✅ in the shared movement step (`ledgeAhead`), so both sides agree; ledges up to 1.6 m |
| 40.10 | Hit reactions and deaths; bodies stay for a while | nobody vanishes when killed | ✅ a flinch on every hit; `FallenBodies` keeps up to eight bodies for 20 s |
| 40.11 | Knockdowns from cars, explosions and long falls | you tumble, then get up | ✅ cars, running punches, falls of 4 m, explosions, being pulled or jumping out of a car |
| 40.12 | Punching, free of SQL | the server decides every hit | ✅ `combat.melee`, judged by the server; a running punch knocks down |
| 40.13 | Starter pistol with one magazine | everyone spawns able to defend themselves | ✅ holstered pistol, 12 rounds, every life; none in the tutorial |
| 40.14 | Camera punch: recoil, shake, sprint view | softened by "less motion" | ✅ `CameraFeel`: recoil, shake, wider view at a sprint; 15% of it with less motion |
| 40.15 | Playtest with five or more people | most say moving and fighting feel like GTA | ⛔ needs players |

---
## Phase 41 — Cars  🟨 (done, not yet played by a group)
Driving is fun with no goal at all.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 41.1 | Sideways grip: handbrake drifts and weight | same result on client and server | ✅ `grip` in the shared car step: the handbrake or too much speed in a turn lets the car slide; checked in the game |
| 41.2 | Chase camera: free look, speed-based view, shake | mouse looks around while driving | ✅ `ChaseCamera`: the mouse looks round, the view swings back when left alone; further back and wider with speed |
| 41.3 | Tyre smoke, skid marks, exhaust and sparks | drawn locally, at budget | ✅ `CarEffects` and `StreetEffects`: three pooled draw calls, nothing sent |
| 41.4 | Car damage, smoke, fire and explosions | server-owned health; an explosion hurts those near it | ✅ `CarSystem`: crashes and bullets take car health, at 0 it burns 5 s and blows up; a wreck is replaced after 40 s |
| 41.5 | Passengers | a squad fits in one car | ✅ squad-mates take the free seats (4, or 2 in a sports car or on a bike) |
| 41.6 | Shooting from cars | drivers and passengers can fire, server-judged | ✅ pistol and SMG out of the window, wider on the move; a car stops bullets |
| 41.7 | Carjacking and bailing out at speed | traffic cars can be taken; jumping out hurts | ✅ strangers are pulled out below 5 m/s; jumping out above 4 m/s throws and hurts |
| 41.8 | Motorbikes | a fast, fragile two-wheeler | ✅ built in code (the car pack has none); its rider is in plain sight and thrown off in a crash |

---
## Phase 42 — Gunfights  🟨 (done, not yet played by a group)
Every shot lands with weight.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 42.1 | Impacts: dust, sparks, bullet marks and shell casings | drawn locally, pooled | ✅ `Gunfire`: holes, dust, sparks and brass from the shots already sent; checked in the game |
| 42.2 | Cover: snap to walls and cars, lean out to fire | client and server agree | ✅ in the shared movement step (`sim/cover.ts`), carried in two bytes; checked in the game |
| 42.3 | Weapon wheel | one key holds every gun | ✅ `WeaponWheel` on E (hold), LB on a controller, a tap on touch |
| 42.4 | Aim assist for gamepad and touch | off for mouse | ✅ `AimAssist`: controller and touch only, can be switched off |
| 42.5 | Reloading | a magazine runs out and is changed | ✅ R or an empty magazine; the server counts the time; an earned gun brings one spare magazine |

---
## Phase 43 — A living street  🟨 (done, not yet played by a group)
The city reacts to you.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 43.1 | Animated pedestrians | people, not boxes, at budget | ✅ the bodies of the players, animated from a texture of poses worked out once at load (idle, walk, run, fall, at the wheel); one draw call per kind of body, box figures beyond 60 m or before the bodies load |
| 43.2 | Pedestrians react: dive, flee, shout, get knocked down; they never die | the server owns nothing about them but the rule | ✅ they run from shots and blasts, dive from cars coming at them, go down to fists, bullets and bumpers, then always get up and run; a shout you can hear. Each client makes its own crowd; the server knows nothing of it |
| 43.3 | Visible drivers in traffic | no car drives itself to the eye | ✅ you see into cars (half the window's pixels are left out, so no sorting), with a driver in every one that moves; taking a traffic car throws its driver onto the road |
| 43.4 | Street lights, trees, signs, benches and shopfronts | each district reads as a place | ✅ lamps that light the road at night, trees, benches, bins, hydrants, crates, stalls, newspaper boxes, awnings and lit signs, chosen by district from the city's seed; one draw call per kind; cars knock them over and they stand again when nobody is near |

---
## Phase 44 — Wanted level  🟨 (done, not yet played by a group)
Escaping the police is a chase.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 44.1 | Police cars with lights and sirens | officers arrive driving | ✅ officers come in police cars that drive themselves over the street grid with the same commands and physics as a player's car, pull up and get out; in a car chase they follow and the one beside the driver shoots. Their cars can be taken |
| 44.2 | Search area: break the line of sight, then stay out of the circle | the circle shows on the minimap | ✅ the police go by where they last saw you, shown as a circle on both maps; outside it and unseen a star goes every 15 s, hiding inside takes four times as long |
| 44.3 | Witnesses call crimes in | an unseen crime earns no star | ✅ guards and officers report at once, anybody else needs 4 s to call and can be stopped; in the open street somebody always sees, inside a block only who can really see you. Taking a car counts only in front of an officer or guard |
| 44.4 | Arrests | a stopped player can be busted | ✅ standing still (or lying) next to an officer for 2.5 s: guns and half the cash are gone, you start again at the hospital; at one star officers never shoot |
| 44.5 | Spike strips and a helicopter at five stars | both can be escaped | ✅ spikes before the roadblock flatten tyres (half the speed, half the grip) and leave room at the kerb; the helicopter searches with a light, loses you under a roof and is slower than a car |

---
## Phase 45 — SQL as your phone  🟨 (done, not yet played by a group)
A query feels like a hack, not a form.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 45.1 | The phone: Contacts, Jobs, Map, Hack, Shop and more behind one key | most hotkeys become apps | ✅ P takes out the phone: 15 apps (Hack, Map, Jobs, Contacts, Shop, Messages, Skills, Clothes and more), worked with the arrows and Enter, by mouse or by touch. The eleven screens that had a key of their own no longer need one; a player can still set one |
| 45.2 | Walk with the phone open | the character holds it; the world stays in view | ✅ you walk and look round with the phone out; your character holds it, and so does everybody who has a question open, for all to see. While the question panel is open the view slides over, so the street stays centred in the free part |
| 45.3 | A solved query does something you can see | a door blows, lights go out | ✅ a vault lock cuts the power to the block, the last one blows out of the door and shakes the view; guns and ammo come by drone; healing glows. Everybody near sees it |
| 45.4 | Key hints shown only when useful | no wall of text at the start | ✅ the wall of keys is gone: one short tip at a time when it applies, twice at most, never after you did it. What F does is a small key cap at the lower edge |

---
## Phase 46 — Heists and opening  🟨 (done, not yet played by a group)
The first minute and the last feel like a film.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 46.1 | Opening: a getaway already under way | a new player acts within ten seconds | ✅ a new player starts at the wheel of a moving car with $1,500, one star and a safehouse to reach (once per player, five at a time); anybody in the middle of something, or who comes back, does not |
| 46.2 | Big moment cards in our own words and art | heist done, downed, caught | ✅ cards in our own words and drawings for the getaway, the cash out of the vault, the score banked, the police lost, an arrest, a driver's cut and a landed jump; the street goes grey while you are down |
| 46.3 | Crew roles in a heist, with a getaway driver | a squad splits the job | ✅ every member of a squad is told their part from the first lock on; a mate who drives the crew home is paid 15 % of the take on top |

---
## Phase 47 — Bigger world  🟨 (done, not yet played by a group)
Room to drive, once driving is fun.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 47.1 | Larger map with a highway | server tick and network budgets hold | ✅ every street runs out to a four-lane highway ring with its own traffic and police; the world is 600 m across. Server tick 0.65 ms mean at 100 players (budget 15), 2.4 KB/s per client (budget 4) |
| 47.2 | Waterfront and hills | the edge of the city is a place | ✅ a beach, a pier and the sea to the south, hills to climb on the other three sides, trees, lamps and benches; on both maps |
| 47.3 | Stunt ramps and jumps | landing one is rewarded | ✅ eight ramps; each pays once a round for a clean landing, all eight pay extra |
| 47.4 | Final pass: full checks, performance, docs | CI green; budgets recorded | ✅ every CI step passes locally (3,057 tests, lint, types, questions, build) and all 8 browser tests; first load 3.6 MB (budget 8), tick 0.65 ms at 100 players and 2.5 ms at 200 (budget 15), 60 fps with up to 180 draw calls and 280,000 triangles. The bots are lighter than people, and no student laptop has been tried: see 40.1 |

---
## Phase 48 — People in real clothes  🟨 (the standard since 2026-12-14; a student laptop is still to be tried)
The people look and move as if they belong in the city. Built behind a switch (48.1–48.6), then made the standard by the owner (2026-12-14).

| # | Subphase | Done when | Status |
|---|---|---|---|
| 48.1 | Trial: one dressed person with recorded motion, behind `?people=dressed` | the owner has seen him walk, sprint, aim and ride | ✅ a man in a hoodie (Microsoft Rocketbox, MIT) with recorded walk and runs, a shouldered rifle and a seat on the motorbike; ~560 kB, no slower than today's character on an M1 |
| 48.2 | A crew of six who are easy to tell apart | the owner has seen them | ✅ three men and three women, picked by player number; you see yourself as others see you. 3.2 MB in all, no slower on an M1. The far copy of the 48.1 man had lost its head: fixed and tested |
| 48.3 | The crowd in real clothes, the crew standing in | the owner has seen the streets | ✅ passers-by and drivers with real clothes, dyed so that two of the same body differ. With 150 people close by an M1 draws 221–256 frames a second (212–261 before: no difference we can measure). Poses take 5.8 MB (2.3 MB before) and 0.36 s to work out while loading (0.17 s before). Not tried on a student laptop. |
| 48.4 | Passers-by of their own, unlike any player | the owner has seen the streets | ✅ two men and two women in everyday clothes (0.8 MB), dyed in whole pieces so that no shirt colours a pair of trousers. 235–250 frames a second with 150 people close by on an M1 (250–268 in today's game, within the noise); 0.26 s of work while loading |
| 48.5 | Police, SWAT and bank guards in uniform, loaded after play starts | the owner has met them | ✅ a guard in cap and tie, an officer in a vest, and SWAT from four stars up (`swatFromStars`, looks only). 1.5 MB, asked for when play has started; the first load stays at 7.3 MB of 8. Twenty officers close by: 242–249 frames a second on an M1, twenty SWAT 220–229 (twenty of the crew 232–236). One frame of 70–80 ms when they arrive. Drivers hold the wheel now. Not tried on a student laptop |
| 48.6 | Masks, earned colours, the handlebar, and choosing who you are | the owner has tried them | ✅ masks are drawn over the wearer's own face and fit all six; earned outfits dye the real top and leave skin, shirts beneath and buckles alone; riders hold the handlebar (passengers the driver) and shoot with one hand; the wardrobe has a row of portraits, free for everybody. Twenty people in outfit and mask: 221–237 frames a second on an M1 (231–244 without). A 0.45 s freeze at the first mask was found and moved behind the loading screen. Not tried on a student laptop |
| 48.7 | The standard characters for everybody | no switch; the first load within budget; every check green | ✅ everybody gets them; the plain figures of before are downloaded only if the people cannot be, or with `?people=plain`. First load 6.7 MB of 8 (7.5 before). On an M1 245–257 frames a second (247–264 with the plain figures), 2.2 s to start (1.6 s) from this computer; without a graphics card 9.4 s (11.7 s). A wardrobe catalogue saved before the people gets them by itself. Not tried on a student laptop |

---
## Phase 49 — A smaller codebase  ✅ (merged 2026-12-15)
Requested by the owner (2026-12-15): less code and far fewer admin settings, with nothing a student or teacher can see changed (looks, speed, play). Teacher features all stay. Baseline at the start: 92,000 lines of code and 47,000 of tests; 733 admin settings in 23 sections.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 49.1 | One database: PostgreSQL only | no SQLite store or content snapshot is left (SQLite stays as the grading sandbox, and as the input of a one-time import of old files); the game reads its content from PostgreSQL into memory | ✅ the game server and every match thread hold questions, settings and cards in memory (`GameContent`); the admin, its tests and the tools use PostgreSQL only (`npm run dev:server`/`dev:admin` start the dev cluster); the one container runs its own PostgreSQL in `/data/pg` and copies an old `/data/heist.db` in once. Found on the way: a re-marked brief never reached the student's profile on PostgreSQL (fixed) |
| 49.2 | Gameplay numbers are fixed values in code | only teaching choices are admin settings; every other value is today's default, unchanged | ✅ heist, guns, cars, day and night, the city, XP and ranks, the city database, dialect packs, reward icons, learning measures and the tutorial's questions are the `shared/src/config` defaults; the admin keeps challenge rules, reward tiers, name rules, privacy, modes, the story, the cheat code and the Google client. Matches no longer re-read settings each round (a class's own round rules still apply) |
| 49.3 | A smaller admin settings page | the page shows only what is still a setting | ✅ eight cards instead of twenty; the class editor lists the fixed dialect packs |
| 49.4 | One store for a player's progress | the small per-player stores share one table and one class | ✅ looks, data chips, upgrades and story steps are rows of `player_items` behind `PlayerItems` (migration 26 moves the old rows); XP, contracts, ghosts and the leaderboard keep their own tables, whose shapes differ |
| 49.5 | Final check | every CI step and browser test green; download size, frame rate and server tick as before; docs true | ✅ CI green (3,071 tests) and 8 of 8 browser tests; `client/` and `shared/` are unchanged, so the download (526.8 kB code, 6,674 kB first load) and the frame rate are as before; tick 0.57 ms at 100 players (was 0.65). 2,000 lines of code and 750 of tests fewer; 23 settings sections down to 8. The container image was not built on the Mac (no Docker there); CI's image smoke test covers it |

---
## Phase 50 — A simpler console for teachers and admins  ✅ (pushed to main 2026-12-15)
Requested by the owner (2026-12-15): fewer things to configure, a clear structure, and the look of Newton School of Technology's own platform (white surfaces, Newton blue, amber for what needs attention, dark cards for what is live), formal and enterprise-ready. Today: a sidebar of 13 links, a class page of twelve stacked sections, a question editor that shows SQL and JSON side by side.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 50.1 | The Newton look and a top navigation | five places in the top bar instead of 13 links; an account menu holds the theme, privacy and sign-out; contrast stays WCAG AA in light and dark | ✅ Home, Classes, Questions, Marking (with the number waiting) and Library, plus School for admins; old addresses redirect; the contrast test covers the new amber and the night cards |
| 50.2 | A home page that says what needs you | a teacher lands on their classes and the briefs, terms and rooms waiting for them | ✅ "Needs you" lists briefs to mark and terms to accept; classes are night cards that show the room's state |
| 50.3 | One class, six tabs | overview, students, questions, rounds, learning and setup; setup shows the four choices most classes make, the rest behind "More options" | ✅ each tab has its own address; the overview holds the room, a ready-to-play checklist and the join code |
| 50.4 | Writing a SQL question in three steps | story, tables and the answer, each checked as you go; the rarely used fields folded away; import and export on the question bank | ✅ the editor walks through story, tables and data, and answer, then Try it; the task kind is a list; import and export are a button on the bank |
| 50.5 | Library and school admin as tabbed pages | pools, concepts and heists in one place; settings in three groups beside users and the audit log | ✅ Library (pools, concept cards, heists) and School (settings in three groups, people, audit) are tabbed pages; Marking has a page head |
| 50.6 | Final check | every CI step and browser test green; every page seen in light, dark and on a phone | ✅ CI and the 8 end-to-end tests pass; checked in light, dark and on a phone |

---
## Phase 51 — The GTA details still missing in play  ✅ (pushed to main 2026-12-15)
What open-world crime games do that this game does not yet, in our own words and drawings. Already done in earlier phases: the round radar, wanted stars and search circle, weapon wheel, phone, big moment cards, a getaway opening.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 51.1 | Place names | entering a district shows its name and the street, lower right, as GTA does | ✅ districts and SQL-named streets (avenues north–south, streets east–west), named once you have held a place for a moment |
| 51.2 | The car's name | getting into a car shows what it is | ✅ four car names, shown where the place is |
| 51.3 | Cash as one green figure that ticks | money gained or lost shows as +$ or −$ under the cash | ✅ banked is the large green figure, cash on you a smaller amber line; gains and losses tick as +$ or −$ |
| 51.4 | Mission titles | a heist or a story job opens with its title in large type | ✅ a side job or the story's next step opens with its title in large amber type |
| 51.5 | Wasted and busted | the screen greys and slows with one large word, then the card | ✅ "Wasted" and "Busted" over a slow grey and a creeping zoom, then the card |
| 51.6 | Final check | frame rate and first load as before; every check green | ✅ first load 6,676 kB of 8,192, code 528.8 kB gzip; the render-budget tests pass |

---
## Phase 52 — Python coding questions  ✅
Requested by the owner (2026-12-15): teachers write coding (DSA) questions beside the SQL ones; Python first, the answer checked by what the program prints. A coding question earns rewards exactly as a SQL question does, and the SQL questions do not change.

**Decisions**
- **One more task kind, not a second question system.** `task.kind: "code"` joins write, fix, choice and the rest, with its own `TaskHandler` (the Strategy registry from Phase 17). The challenge service, the socket, rewards, hints, lockouts, the learning record and class release work as they do for SQL. A code question has no tables, so `schema_sql` and `data_gen` become optional for this kind only.
- **Student code never runs in the game server or the admin.** It runs in [Piston](https://github.com/engineer-man/piston) (MIT), self-hosted as its own pod. Python is baked into its image, so the pod needs no internet at all: a NetworkPolicy lets only the game server and the admin reach it, and lets it reach nothing. Piston uses Linux sandboxing (`isolate`) and needs a **privileged container**; it gets its own node where the cluster allows that (see "Needs the owner").
- **One sandbox run per submission.** A small runner script in the job runs the student's file once per test with its own input, time limit and output cap, and prints one JSON line of results. That is one Python start-up per submission instead of one per test, which matters at 100 players.
- **Checked by printed output.** Line by line, ignoring trailing spaces and trailing blank lines; a question may ask for an exact match.
- **Different tests for each student** (the anti-copy rule, as for SQL). Test inputs may use `{param}` placeholders filled per student from the question's seeded params; the expected output is worked out by running the teacher's solution on that student's inputs, and cached per seed.
- **What leaves the server:** the statement, the starter code and the sample tests. Never the solution, the hidden tests or their expected output. Feedback on a hidden test says only that it failed and why (wrong output, error, too slow), never its input.
- **When the runner is down,** code tasks answer "unavailable" and the question picker leaves them out, so rewards can still be earned with SQL.
- **Limits are fixed values** in `shared/src/config`: 2 s and 128 MB per test, 64 KB of output, 20 tests, 10 KB of code.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 52.1 | The code question as data | `task.kind: "code"` (language, starter, solution, tests with `sample` flags, compare rule) validates in `shared`; a code question needs no tables; import and export carry it; docs/questions.md describes it | ✅ the `code` task validates in `shared` with limits in `shared/src/config/code.ts`; per-student values are `{{name}}` in code (Python uses single braces); the picker never draws a code question until a runner says it can grade one; CSV gained a `task` column, which also fixes choice, fill and brief questions losing their task in CSV |
| 52.2 | A sealed runner | a `CodeRunner` interface with a Piston client and an in-memory fake for tests; the runner script runs every test in one job with per-test limits; `npm run runner:dev` starts Piston with Python in Docker; `CODE_RUNNER_URL` configures it; a test proves code cannot reach the network or read the server's files | ✅ the runner script, the Piston client, the fake and `npm run runner:dev`; the isolation tests (`PistonRunner.sealed.test.ts`: no network, none of the runner's files, time, memory, output and process limits, 12 jobs at once) pass against the real runner in CI (run 49828828000, 2026-12-16). Docker on the owner's Mac still cannot pull from ghcr.io, so locally they stay skipped |
| 52.3 | Grading on the server | `CodeTaskHandler`: prepare sends statement, starter and samples; Run checks the samples for free (with the usual cooldown); Submit checks every test; feedback shows samples in full and hidden tests as passed or failed; a runner that is down gives "unavailable" and the picker skips code questions | ✅ `CodeTask` runs a program only in the runner and compares output; Run checks the samples, Submit every test; hidden tests report only passed and why; `WatchedCodeRunner` checks the runner every 30 s and on every run, and the picker hands out coding questions only while it answers; a program travels as `answer.code`. Tested with the fake runner; the real Piston waits on Docker pulling from ghcr.io (52.2) |
| 52.4 | Different tests for each student | `{param}` in test inputs, expected output from the solution per seed (cached); two students get different hidden tests; the 100-seed QA gate covers code questions | ✅ `{name}` in test inputs and `{{name}}` in the starter and solution take each student's values; the solution's outputs are cached by solution and input (`OutputCache`, 5 000 entries); the QA gate runs solutions when `CODE_RUNNER_URL` is set (else warns), and applies the 5% same-answer rule to each student's tests |
| 52.5 | The pop-up for code | a Python editor (the language loaded only when a code question opens), the statement, the sample tests, Run and Submit, a results list, and a traceback trimmed to the student's own lines; the first load stays under 8 MB | ✅ the editor's Python mode is its own 18 kB gzipped chunk (`@codemirror/lang-python`), loaded when a coding question opens; samples shown, no tables; programs go as `answer.code` on Run and Submit; a per-test list with tracebacks trimmed to `main.py`; drafts kept apart from SQL. Checked in the browser with the test fake (no real runner yet); e2e 8/8 |
| 52.6 | Writing a code question in the admin | the three steps become Story, Tests (sample and hidden; "fill expected output from the solution") and Solution (starter and solution); saving checks that the solution passes every test on five seeds and the starter fails at least one | ✅ Story / Tests / Solution steps replace the task JSON for a Python question; saving runs the solution (must pass every test) and the starter (must fail one) on 5 seeds when a runner answers, else saves unchecked with a notice; "Try it" runs a teacher's program; the QA gate does the same checks on 10 seeds. Checked in the browser without a runner |
| 52.7 | Starter content | 20 Python questions, four per tier (strings, lists, dictionaries, sorting and searching, recursion), with hints and concept cards, released to a class like SQL questions | ✅ `content/questions/code-python.json`: 20 questions, four per tier and per topic, two hints each, five concept cards and a Python branch in the skill tree; released per class like any question. Their solutions pass and their starters fail on five students when run with local Python (`LocalPythonRunner`, test-only, not a sandbox); the 100-seed gate passes on inputs. Not yet run in real Piston (52.2). Owner's choice (2026-12-16): open play stays SQL only (`code` is out of the default `taskKinds`); a class asks the Python questions its teacher releases |
| 52.8 | Deployment | a Piston image with Python built in CI; a Kubernetes Deployment, Service and NetworkPolicy (in from the game and admin only, nothing out); the all-in-one image can point at a runner or leave code questions off | ✅ `deploy/runner/Dockerfile` (Piston with Python 3.12.0 baked in, as Piston's own installer does it), built, tested and published by `.github/workflows/runner.yml` as `sql-heist-city-runner:py3.12.0-1` (publicly pullable); `deploy/k8s/runner` (Deployment, Service, NetworkPolicy: in from the game and admin only, nothing out) in a privileged namespace per environment, the game's staying restricted; each overlay sets `CODE_RUNNER_URL`; `deploy.sh` rolls the runner out first and deploys the game even if it fails (rehearsed with a stand-in kubectl); the all-in-one image takes `CODE_RUNNER_URL` or leaves coding questions off. Not yet rolled out to a real cluster: that needs `kubectl apply -k deploy/k8s/cluster` again |
| 52.9 | Final check | a load test at 100 players' submit rate keeps the tick under 15 ms and a submission answered within 3 s; CI green; an end-to-end test where a student solves a Python question for a heal | ✅ **Load:** `codeLoad.test.ts` (and `load:bots -- --code <url>`) plays 100 bots in the city on the real 20 Hz loop while 100 students open, Run and Submit the shipped Python questions through the real challenge service, an action every ~10 s each; on local Python the tick's p95 was 9.6 ms and the slowest Submit 0.32 s, with nothing gone wrong (docs/backend.md). **End to end:** `server/src/heist/PythonHeal.test.ts` heals a hurt student in a class match with the released Python question; the browser test `e2e/code.spec.ts` solves one in the real pop-up in a class for a gun (a heal is refused at full health, and nothing outside the game can hurt a student); the e2e stack runs Python through a local Piston stand-in. All 9 browser tests pass. On CI against the real Piston (run 49882793519): the heal test and the 7 isolation tests pass, and the load test gives a tick p95 of 9.1 ms and a slowest Submit of 0.29 s, 123 solved, nothing wrong. The main CI run is green with all 9 browser tests (run 49882793647, 2026-12-17) |

**Needs the owner**
- **A privileged pod.** Piston needs one. Some managed clusters (GKE Autopilot, for example) refuse privileged pods; then the runner needs a separate small VM or node pool. Which cluster this deploys to decides it, before 52.8. **Decided (2026-12-16):** the game deploys to a cluster that allows privileged pods (not GKE Autopilot), and the runner runs in that same cluster beside the game, reachable only from the game server and the admin.
- **Docker running on this Mac** for 52.2 onward. Everything before that, and every unit test, uses the fake runner.
- **Later, not in this phase:** C++ and Java (Piston has them; mostly a matter of compile time and memory limits), and checking a function's return value instead of printed output.

---
# Phases 53–65 — As close to GTA as a browser gets
Approved by the owner on 2026-12-24, who also said that every student has a MacBook Pro or a high-end gaming laptop and at least 50 Mbps. That replaces the older minimum (a 2020+ laptop with 8 GB), and with it the budgets of Phases 40–47.

**New budgets** (docs/rules.md §4): play starts within 25 MB, up to 300 MB more streams in and is kept for next time; 60 fps is the target and 30 the floor; under 1,500 draw calls and 5 million triangles; client code under 2 MB gzipped. The server's budgets do not change.

**Decisions**
- **WebGPU, through three.js.** Hundreds of real lamps, bounced light, reflections and temporal upscaling are ready-made there and out of reach in WebGL. On an M1 MacBook Air, a test street with 2.8 million triangles, 200 lamps, reflections and bounced light took 35 ms a frame; without them 22 ms.
- **One look for everybody.** When frames run long, the picture is drawn with fewer pixels and scaled up. Effects are not switched off one by one any more.
- **Heavy effects at a fraction of the screen.** Bounced light and reflections run at a quarter of the screen's width and height. At full size they took 114 and 222 ms on the same machine.
- **A browser without WebGPU still plays,** through three.js's WebGL 2 fallback, with a simpler picture.
- **Every new asset is CC0, MIT or CC BY,** listed in docs/credits.md. Large art lives outside the code repository.
- **The SQL pop-up stays readable** in every light, and the world never pauses. No blood: this is a school game. Everything here is scenery; the server still decides damage, cash and grading.
- **The playable map stays its size** until Phase 65; a bigger one is a gameplay decision.

**How every phase is checked:** the same camera spots before and after, timed; the budgets above; every check green.

## Phase 53 — A new engine  ✅
The same game, sharper and steadier, ready for the light that follows.

| # | Subphase | Done when | Status |
|---|---|---|---|
| 53.1 | Budgets and plan in the docs | rules, frontend.md and CLAUDE.md say what is above | ✅ |
| 53.2 | Fixed camera spots | `?view=<name>` stands the camera at a named spot at a fixed hour, and one call times it; the numbers before the move are written down | ✅ nine spots; `npm run look` photographs and times them; 17–19 ms a frame on an M1 MacBook Air before the move (docs/performance.md) |
| 53.3 | Materials as nodes | every custom shader (kit, cars, props, people, crowd, sky, sea, land, rain, particles, power cut) is a node material that WebGPU and WebGL 2 both understand | ✅ no WebGL-only shader left |
| 53.4 | The WebGPU renderer | the game, the kit page and the character page draw with it; no errors in the console; the look matches the old one | ✅ and players of a kind share their shaders, so nobody joining makes the game stutter |
| 53.5 | Post-processing and upscaling | scene, bloom and temporal upscaling in one pipeline; the quality ladder changes the number of pixels, not the effects | ✅ `render/PostFx.ts`; sharpness goes back up by itself when there is room |
| 53.6 | Final check | no view slower than before the move at the same sharpness; end-to-end tests pass | ✅ 9–12 ms a frame where it was 16–19 (docs/performance.md); all nine end-to-end tests pass; starts faster without a graphics chip too |

## Phase 54 — Light  ✅
| # | Subphase | Done when | Status |
|---|---|---|---|
| 54.1 | Light from the sky | shade is lit by the sky's own colours; film-like tone mapping; exposure follows the hour | ✅ `render/skyLight.ts`: the sky’s colours light the shade and show in glass; clouds dim the sun |
| 54.2 | Shadows down the whole street | three shadow ranges, crisp near you, reaching 300 m; the crowd casts shadows | ✅ `render/SunShadows.ts`: 14, 60 and 320 m, the far ones drawn less often |
| 54.3 | Bounced light and contact shadows | corners darken, coloured walls tint what stands by them; clean, no grain | ✅ `render/NearLight.ts` within 4 m; banks are lit by their lamps (`render/rooms.ts`) |
| 54.4 | Reflections | glass, cars and polished floors reflect the street | ✅ `render/reflections.ts`: up to 45 m, then the sky |
| 54.5 | Sun rays and haze | light shafts between buildings; distance fades into haze instead of a wall at 170 m | ✅ `render/SunRays.ts`, `render/haze.ts`: the whole city is in view |
| 54.6 | Final check | before and after, timed; the SQL pop-up readable at every hour | ✅ 14–18 ms a frame on an M1 MacBook Air (docs/performance.md); a first visit no longer freezes; all nine end-to-end tests pass; pop-up checked at 7:00, 12:00, 17:20 and a rainy 22:00 |

## Phase 55 — Night city  ✅
| # | Subphase | Done when | Status |
|---|---|---|---|
| 55.1 | Hundreds of real lights | every street lamp lights the road, walls, cars and people near it, at a fixed cost | ✅ |
| 55.2 | Car lights | headlights with a beam, red tail and brake lights, police lights on the walls | ✅ |
| 55.3 | Neon and shop fronts | signs and windows throw their colour on the pavement | ✅ |
| 55.4 | Lit rooms | windows light up room by room in their own shades, and more go dark as it gets late | ✅ |
| 55.5 | Glow in the air | lamps and headlights shine through haze and rain | ✅ |
| 55.6 | Final check | before and after, timed; end-to-end tests; a night you can play in without lamps too | ✅ |

## Phase 56 — Sky and weather  ✅
| # | Subphase | Done when | Status |
|---|---|---|---|
| 56.1 | The sky | clouds have depth, move, are lit by the sun and throw shadows; round stars and a moon behind them | ✅ |
| 56.2 | Wet streets | the ground gets wet and dries again; puddles mirror the street, with rings from the drops | ✅ |
| 56.3 | Rain that lands | drops hang in the world, shine near lamps, splash where they land and stay out of buildings | ✅ |
| 56.4 | Lightning | bolts, flashes and thunder in storms, at the same moment for everyone, gentle for those who ask | ✅ |
| 56.5 | Fog | drifts in banks and hides the sky as well as the street | ✅ |
| 56.6 | Final check | before and after, timed; end-to-end tests | ✅ all nine end-to-end tests pass; the city opens after 12 s on a first visit and 4 s later on |

## Phase 57 — Cars  ✅
| # | Subphase | Done when | Status |
|---|---|---|---|
| 57.1 | Models | twenty real car models under a licence we may pass on, with wheels, glass, paint and lamps told apart | ✅ 8.7 MB, downloaded beside the start of the game |
| 57.2 | Paint, glass and inside | glossy paint in any colour; seats and people behind the windows | ✅ one material for all of them |
| 57.3 | Lights | headlights, brake lights, a taxi sign and a police light bar on the car itself | ✅ |
| 57.4 | Damage | dents, scratches, cracked glass and dead lamps as health drops; wheels and bonnet fly off when it blows up | ✅ |
| 57.5 | Final check | before and after, timed; riding the new motorbike looks right; end-to-end tests | ✅ all nine end-to-end tests pass; traffic costs 0.4 ms more than before |

## Phase 58 — Buildings  ✅
| # | Subphase | Done when | Status |
|---|---|---|---|
| 58.1 | Surfaces | walls, roofs and pavements are photographed brick, stone, plaster, iron and paving with their relief | ✅ twenty surfaces, 5.7 MB |
| 58.2 | Houses | every district has its own kinds of house, with windows cut into the walls, doors, bands and cornices, on all visible sides | ✅ |
| 58.3 | Rooms | furnished rooms behind the windows: homes and offices, lit by their own lamps at night | ✅ |
| 58.4 | Iron and roofs | fire escapes, balconies, water tanks, stair houses, coolers, aerials | ✅ |
| 58.5 | Skyscrapers | glass and stone towers downtown, up to 52 storeys, without the server knowing | ✅ |
| 58.6 | On the walls | shadows under cornices and balconies, billboards, painted adverts; helicopters keep clear of towers | ✅ adverts on roofs and painted on walls |
| 58.7 | A skyline far off | another city across the water, lit at night | ✅ with a suspension bridge |
| 58.8 | Final check | before and after, timed; end-to-end tests | ✅ all nine end-to-end tests pass; most views cost 1 to 4 ms more, the street from 0.6 to 1.1 million triangles less |

## Phase 59 — Streets  ✅
| # | Subphase | Done when | Status |
|---|---|---|---|
| 59.1 | Paint and wear | stop lines, arrows, crossings, parking bays; cracks, patches, tar, oil, lids and drains; tags on walls | ✅ one draw call |
| 59.2 | Traffic lights | signals at every junction show the rule the server's cars follow; cars wait behind the line; street names and signs | ✅ |
| 59.3 | Overhead | power lines on poles, strings of lamps over the market | ✅ three draw calls |
| 59.4 | In the air | steam from the lids, litter and leaves in the wind | ✅ moved by the graphics chip, two draw calls |
| 59.5 | On the pavement | better lamps, benches, bins, hydrants, stalls; bus stops, meters, mail boxes, skips; shops sell what their sign says | ✅ |
| 59.6 | Final check | before and after, timed; end-to-end tests | ✅ docs/performance.md; 8 of 9 end-to-end tests passed in the full run, the city's draw budget timed out once while other work ran beside it and then passed twice on its own |

## Phase 60 — Nature and coast  ✅
| # | Subphase | What you see | Status |
|---|---|---|---|
| 60.1 | Trees | planes and maples in the streets, pines on the hills, palms on the promenade; leaves move in the wind | ✅ three shapes per kind for near and far |
| 60.2 | Land | photographed turf, earth, rock, sand and asphalt in place of plain colours | ✅ |
| 60.3 | Grass | blades of grass round you on the open land | ✅ one draw call |
| 60.4 | Sea | waves that roll in, break into foam and wash up the sand; wet sand; higher in a storm | ✅ |
| 60.5 | Squares | trees, benches and bushes in planters on the open lots; the old kit is gone from the game (1.1 MB) | ✅ also put floating benches, bins and boxes of 59.5 back on the ground |
| 60.6 | Final check | timings, end-to-end tests | ✅ all 9 end-to-end tests pass. The first run failed: without a graphics chip the grass and full trees were too slow to play, so browsers without WebGPU now get lighter trees and no blades |

## Phase 61 — People  ✅
| Sub | What | Done when | Status |
|---|---|---|---|
| 61.1 | The crowd | 23 people instead of 4, sharper close by, 23 recorded moves for men and 23 for women, one move melting into the next | ✅ |
| 61.2 | Things to do | they talk in pairs, sit on benches, wait for the bus, look at phones and cross with the lights | ✅ |
| 61.3 | Falling | whoever is put down falls over what is there, the way they were hit; no blood | ✅ |
| 61.4 | Players' feet | feet stand on steps, kerbs and slopes; heads look round | ✅ |
| 61.5 | Sharper players | more triangles and finer clothes close by | ✅ |
| 61.6 | Final check | timings, end-to-end tests, documents | ✅ |

## Phase 62 — Action  ✅
| Sub | What | Done when | Status |
|---|---|---|---|
| 62.1 | Smoke, dust and fire | smoke is lit by the sun and by the fire under it, fades where it meets a wall, and throws light on the street | ✅ |
| 62.2 | Guns | muzzle flash that lights the shooter and the wall, a wisp of smoke, cases that fall and roll; the guns themselves have real shapes | ✅ |
| 62.3 | Hits | sparks from metal, dust from concrete, splinters from wood, and a mark that fits what was hit; no blood | ✅ |
| 62.4 | Glass and debris | windows and windscreens break into pieces that fall; an explosion leaves pieces and a burnt patch | ✅ |
| 62.5 | Final check | timings, end-to-end tests, documents | ✅ docs/performance.md; all nine end-to-end tests pass, with more time to wait for the first picture: players are drawn again without a graphics chip, and their shaders take a processor 10 s |

## Phase 63 — Banks  ✅
| Sub | What | Done when | Status |
|---|---|---|---|
| 63.1 | Surfaces | floors, walls and ceilings are photographed marble, wood, carpet, stone and steel; polished ones mirror the room | ✅ |
| 63.2 | Rooms | skirting, panels, cornices and coffered ceilings with real depth; windows you look out of at the real street | ✅ |
| 63.3 | Vaults | a heavy round door with its works to be seen, walls of deposit boxes, cash you would want | ✅ |
| 63.4 | Alarm | turning red light that sweeps over walls, floor and people | ✅ |
| 63.5 | Offices | real furniture and what lies on it: lamps, screens, papers, books, plants | ✅ |
| 63.6 | Final check | timings, end-to-end tests, documents | ✅ docs/performance.md; the end-to-end limits on triangles went up for the furniture |

## Phase 64 — Sound and camera  ✅
Recordings are still wanted: the one large free library does not let programs fetch from it, so somebody has to choose and download them. Until then the sounds are made in code, and better than before; a recording can take the place of any of them.

| Sub | What | Done when | Status |
|---|---|---|---|
| 64.1 | Better sounds | guns with a crack, a boom and a roll; bullets that hiss past; cases that ring; engines with gears; six kinds of floor | ✅ |
| 64.2 | Sound in space | each ear hears for itself; streets, halls and vaults echo as they should; walls and distance dull what is behind them; far shots come late | ✅ |
| 64.3 | The city's own sound | traffic behind the houses, birds, crickets, people talking, the hum of a bank's rooms | ✅ |
| 64.4 | Camera | it leans, lands, shakes and speeds up with you, and all of it can be turned off | ✅ |
| 64.5 | Photo mode | hide the screen, move the camera round yourself, choose a look and save the picture; the world does not wait | ✅ |
| 64.6 | Final check | timings, end-to-end tests, documents | ✅ nothing new to pay for in a frame; the pause at the first key press is gone |

## Phase 65 — Final check  🟦

| Sub | What | Done when | Status |
|---|---|---|---|
| 65.1 | Memory | nothing is kept twice that the graphics chip already has | ✅ 540 MB less |
| 65.2 | Speed | the largest needless costs are found and gone | ✅ the rooms of all five banks were drawn from everywhere: 5 ms of a frame, half the draw calls |
| 65.3 | A full match | a real server, sixty bots, and a player who runs, shoots, steals a car, crashes and takes a photograph; no errors | ✅ docs/performance.md |
| 65.4 | When things go wrong | a lost graphics chip does not end the match; a slower laptop finds its sharpness fast and remembers it | ✅ |
| 65.5 | Album | the same nine views before and after | ✅ [docs/album](album/README.md) |
| 65.6 | Last checks | everything CI runs, and the end-to-end tests | ✅ 3,513 tests and all nine end-to-end tests |
| 65.7 | Student laptops | the match on a real MacBook Pro and a gaming laptop | needs the machines |
| 65.8 | A bigger map? | decided | needs the owner |

## Phase 66 — A sharp picture  ✅
The owner played it and missed the sharpness: on their screen the game had stepped down to one pixel in eight.

| Sub | What | Done when | Status |
|---|---|---|---|
| 66.1 | Never soft | the lowest step still looks crisp on a sharp screen, standing and turning | ✅ it draws 2.7 times the pixels of the old lowest step, for about 5 ms a frame |
| 66.2 | Our own upscaler | the picture does not go soft as soon as the camera moves | ✅ |
| 66.3 | Grain in the surfaces | walls, roads, clothes and leaves show the detail their pictures have | ✅ |
| 66.4 | An empty match lets you in | whoever comes to a round everybody has left gets a new one | ✅ |
| 66.5 | Squad buttons | a click is never lost because the panel was redrawn under it | ✅ it was redrawn every second |
| 66.6 | Without a graphics chip | the page answers while shaders are made in a match, so nobody is thrown out for being silent | ✅ two new shaders a frame |

## Phase 67 — The audit's open issues  🟦
From [the QA audit](review/qa-audit.md), 2026-12-26.

| Sub | What | Done when | Status |
|---|---|---|---|
| 67.1 | Come back after a drop | a restarted server or a lost connection puts the player back in the match without a click | ✅ |
| 67.2 | Lighter traffic | under 4 KB/s per client in the real city at 100 players | ✅ 3.9–4.0, was 7.5–7.7 |
| 67.3 | Nothing on top of anything | prompts, subtitles, story card and minimap never overlap; no label under 12 px | ✅ |
| 67.4 | Question mix | Comprehend at 25% of the marks, Solve at 40% | Comprehend ✅ 25%; Solve 60%, needs more questions |
| 67.5 | Full effects on an M1 | decided | ✅ they stay: Phase 68 found the speed elsewhere |
| 67.6 | Guard strength at bank 5 | decided after a playtest | needs students |

## Phase 68 — Smooth on an M1  ✅
The owner, on a MacBook Air: rich to look at, but it lags. Numbers in [performance.md](performance.md).

| Sub | What | Done when | Status |
|---|---|---|---|
| 68.1 | Clouds | a strip of the sky a frame, as was meant | ✅ 12 ms of a 29 ms frame |
| 68.2 | No freezes | shaders are made behind the loading screen, and far fewer of them | ✅ worst frame while running 33 ms; loading takes 3–4 s longer |
| 68.3 | Less work a frame | places worked out once, near shadows in turns, nothing drawn that is far behind you | ✅ JavaScript 5 ms a frame while running, was 17 |
| 68.4 | Aim for 60 | sharpness gives way below 53 fps, not 42, and never below the crisp lowest step | ✅ |
| 68.5 | A long match | an hour's play on the hot laptop | needs the owner |
| 68.6 | After the audit | input shows sooner; people, shadows and vaults cost less | ✅ in a crowd a picture is ready 32 ms after it is begun, was 63 |

## Phase 69 — What a frame is spent on  ✅
Every part of a frame measured, 2026-12-30 and 31. Numbers in [performance.md](performance.md).

| Sub | What | Done when | Status |
|---|---|---|---|
| 69.1 | No tap is lost | a click shorter than a frame shoots, and a shot is sent at once | ✅ |
| 69.2 | Others move evenly | the server's clock never jumps | ✅ it runs at most 4% fast or slow |
| 69.3 | Light and upscaler | the same picture for less | ✅ |
| 69.4 | Only what is seen | no grass out of view, no bank's inside from behind it | ✅ with 69.3 1.5–2.4 ms a frame |
| 69.5 | One shader for the banks' surfaces | thirty-odd fewer to make while loading | ✅ |
| 69.6 | Buildings | their triangles cost less with no visible change | open: 7.5 ms of the street, the largest item left |
