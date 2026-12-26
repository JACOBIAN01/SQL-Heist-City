# QA and performance audit — 2026-12-25

Branch `code-questions` at `e577ba6`, plus the uncommitted fixes listed below. Every number was measured in this audit. Scores are the auditor's judgement; the evidence is beside them.

## Verdict

**7.6 / 10 after the fixes (6.6 before).** The core game works from start to finish and runs at 60 fps on the test laptop. The audit found one critical fault: the question panel printed pieces of the correct query. It is fixed. Before a full class plays, three things still needed work: network traffic was about twice its budget, a dropped connection ended the game until the page was reloaded, and the game had not been run on a Windows laptop.

**Update, 2026-12-26:** the first two are fixed, with issues 13 and 14 and half of 15. Windows is still untested. The scores and measurements below are the audit's own, from the day before; see [Issues](#issues) for what changed.

| Category | Before | After | Main reason |
|---|---|---|---|
| Visual quality | 8 | 8 | Street, bank, vault, night and rain all render correctly; full effects do not hold 60 fps on an M1 |
| Performance | 7 | 7.5 | 60 fps in automatic quality; bandwidth is over budget |
| Smoothness | 7 | 8 | Tab switches no longer lower the picture for good; graphics-memory leak fixed |
| Controls | 7.5 | 8.5 | Movement starts within one frame; Ctrl+W no longer closes the tab unasked |
| Gameplay | 6 | 8 | Whole money loop played; answer leak and locked-out match fixed |
| Audio | 7 | 7 | Works and mutes; nobody listened to it |
| UI / UX | 6 | 7 | Developer text removed; some overlaps remain |
| Stability | 6 | 7 | No crashes, clean soak; no reconnect after a drop |

## How it was tested

- MacBook Apple M1, 8 GB, 7-core GPU, headless Chromium using the real GPU, 1440×900 at 2× (2880×1800), 60 Hz.
- Production build, real game server, real PostgreSQL, all 288 questions. The game was driven with keyboard and mouse input.
- Up to 98 bots on real sockets. Server, bots and browser shared the one laptop.
- iCloud sync and memory swap were active in the background, so treat small differences as noise.

## Benchmarks

Six seconds per scene, camera turning a full circle, without a server connection, so no other players are drawn. The live match below, with 98 bots, also held 60 fps. "1% low" is the rate of the slowest frames.

| Scene | Automatic quality, after fixes: fps / 1% low | Full effects pinned: fps / 1% low |
|---|---|---|
| Street | 60.0 / 59.5 | 55.3 / 29.9 |
| Downtown, dusk | 60.0 / 59.5 | 52.7 / 22.5 |
| Bank 3, outside | 60.0 / 59.5 | 53.5 / 18 |
| Bank 5, vault floor | 59.8 / 44.8 | 52.5 / 22.5 |
| Highway | 57.7 / 25.7 | 56.7 / 22.5 |
| Night storm | 60.0 / 59.5 | 52.3 / 29.9 |

Pinned figures for downtown, both banks and night storm were taken before the fixes; the fixes do not change what is drawn. In automatic quality an M1 drops from bloom to plain anti-aliasing at full sharpness within about 10 s. The highway run had not stepped down yet.

| Measure | Result | Budget |
|---|---|---|
| First frame / playing, local server | 1.0–1.3 s / 1.5–1.8 s | — |
| First download | 6,698 kB | 8,192 kB |
| Draw calls / triangles, live match with 98 bots | up to 405 / 688k | 500 / 1.5M |
| JavaScript heap, live match | 129 → 132 MB in 42 s | — |
| Browser main thread, live match | 29–35% busy | — |
| Server tick p99, 98 socket bots | 7.2 ms; 13.8 ms on a busier run | 15 ms |
| **Bandwidth per client, 98 bots** | **7.5–7.8 KB/s** | **4 KB/s** |
| Key press to movement | median 14 ms, worst 18 ms | — |
| Movement at 300 ms round trip | starts in 16 ms, no position corrections | — |
| CPU slowed 4× (simulated), 3 scenes | 60 fps | 30 fps |

Not measured: video memory in megabytes, GPU load in percent, and frame rates above 60.

## What was played

| Scenario | Result |
|---|---|
| Walk, sprint, crouch, jump, shoot, steal and drive a car | Works; top speed 26 m/s |
| Wrong answer, then a new question | Refused, 10 s wait, new question |
| Solve a question for an SMG | Works |
| Lift to the vault floor, crack three locks | Vault opened, alarm and guards respond |
| Killed by guards | "Wasted" screen, respawn; happened repeatedly |
| Pick up office cash, bank it at a safehouse | $4,000 carried and banked |
| Server stops during play | Clear message; game does not come back by itself |
| 3,000 hostile SQL queries | 0 failures; 63 stopped by the time limit |
| 30 game-minutes, 100 bots, 131 drops and rejoins | No lost progress; heap 24.9 → 25.4 MB |
| Sound | Plays after the first click; silent on N, returns on N |

Picking up the vault's own cash was not completed: guards killed the lone test player each time.

## Issues

### Fixed and checked

| # | Severity | Problem and how to reproduce it | Fix | Check |
|---|---|---|---|---|
| 1 | **Critical** | "Expected output" used the correct query's own text as headings, such as `COUNT(t.id)`. Open "Activity Report". | Unnamed columns read "column 2" | Questions leaking: 75 of 170 → 0 |
| 2 | High | Bodies leaving view kept their bone textures on the graphics card. Sprint through a full match. | Freed when a body is removed | 25 s, same match: +82 textures with 33 departures → +27 with 57 |
| 3 | High | Once everybody left a match, nobody could join for up to 12 minutes, though the lobby said it was open. | The next player starts a new round (taken from `visual-max`, `d6867fe`) | Joined after four minutes empty |
| 4 | High | Ctrl is a default crouch key; with W it closes the tab on Windows, with S or D it opens browser dialogs. | C comes first, other Ctrl keys are blocked, the browser asks before closing | Checked in Chromium on macOS, not on Windows |
| 5 | Medium | A hidden tab or loading pause lowered picture quality for good. | Pauses are ignored | A 3.5 s pause no longer costs a step |
| 6 | Medium | Developer statistics covered the round timer in production. | Shown only with `?perf`, `?debug` or on the dev server | Gone in the production build |
| 7 | Low | A slow start made an honest player look like a lag cheat in the logs. | Claim capped at what the server allows | Not reproduced again; no anomalies in the last 98-bot run |
| 8 | Low | `npm run ci` failed when other worktrees existed; the traffic tests failed on a busy machine. | Folder ignored; tests run on game time | See "Automated checks" |

### Fixed on 2026-12-26

| # | Severity | Problem | Fix | Check |
|---|---|---|---|---|
| 9 | High | A dropped connection was final. | The page says the connection is lost, waits until the server answers, counts down and comes back by itself; the server still holds the seat. It gives up after five minutes, or after three returns in three minutes, and says so. Somebody the server turned away stays out and is told why | Server killed and restarted twice in a real browser: notice within 1 s, playing again 18–20 s after the server was back (development build); 2 browser tests |
| 10 | Medium | 7.5–7.8 KB/s per client. | Empty and city cars are sent every tick only within 40 m, then every 3rd (to 90 m) or 5th tick; a car sends only the fields that changed. Cars with a player inside keep the players' rates | 98 socket bots in the city, old and new code in turn: 7.5 and 7.7 → 3.9 and 4.0 KB/s, same tick time; a test holds the city under 4 KB/s |
| 13 | Low | Prompts sat under subtitles; the story card covered the minimap. | The prompts hide while a subtitle, card or panel shows; on narrow screens the card and subtitles move beside or above the minimap | No overlap at 1440, 1024, 900 and 700 px |
| 14 | Low | Labels of 10–10.6 px. | 12 px at least | A test reads every style sheet |

Fixes 1–8 were checked again on this code: all are present and their tests pass. Headings leaking a query are still 75 of 170 before the fix and 0 after it.

### Open

| # | Severity | Problem | State |
|---|---|---|---|
| 11 | Medium | Full effects are slow on an M1: at 1.6× sharpness the street takes 32 ms a frame, the storm 33 and the night 38 (26–31 fps). The picture has gained a lot since the audit measured 52–57 fps. | The advice does not help: bloom already runs at a quarter of the resolution, and without it a frame is only about 1 ms shorter. More speed means a softer or plainer picture, which is the owner's choice. Automatic quality lowers sharpness by itself, to 1.15× at the least |
| 12 | Medium | A lone player on bank 5's vault floor is killed within seconds of each lock. | Unchanged on purpose: playtest with students before changing guard strength |
| 15 | Low | Question mix. | Half done: 35 new comprehension questions bring "comprehend" from 12% to 25%, its target. "Solve" went from 70% to 60%; its target is 40%, which needs more recall, build and evaluate questions |

### Risk: the `visual-max` branch

**Update, 2026-12-26:** that branch has since been merged, with fixes 1 and 2 in place. Issue 11 has today's frame times.

A copy of that branch ran at 23–32 fps on the same laptop, below the 30 fps floor in five of six scenes. After 20 s of settling, the two scenes re-measured reached about 35 fps. Its first frame took 3.3–4.6 s. It also has issues 1 and 2, so it needs those fixes before it ships.

## Automated checks

| Check | Result |
|---|---|
| Unit and integration tests | 3,184 passed, 10 skipped: 1,733 client and shared, 1,172 server, 279 admin |
| Browser tests (`npm run e2e`) | All 9 passed: 7 in the full run; the 2 draw-budget tests timed out there on a busy machine and passed when run alone, with and without the fixes |
| Format, lint, types, production build | Passed |
| Question check | 288 questions, 0 errors, 20 warnings; Python solutions not run |

With all suites running at once beside iCloud sync (load average 48), five server tests failed. Run alone, the suite passes. Three were timeouts and one measures tick time. The fifth, "never jams", was a flaw in the test: its silent player was removed as idle, which stops the traffic. The test now runs on game time and passed on seven different seeds.

### Again on 2026-12-26

| Check | Result |
|---|---|
| Unit and integration tests | 3,550 passed, 10 skipped: 9 need Docker or Linux for the sealed Python runner |
| Browser tests | All 11 passed |
| Secrets, format, lint, types, production build, download size | Passed |
| Question check | 323 questions, 0 errors, 20 warnings; Python solutions not run |

## Not tested

- Windows, Chromebooks, gaming laptops, high-refresh screens, Firefox and Safari.
- A real school network, or 100 real browsers at once.
- How the game sounds to a person, and screen-reader use.
- Coding questions against the sealed Python runner; the browser test used the local stand-in.

## Next steps, in order

1. Play one full round on a Windows laptop, checking Ctrl+W first.
2. Playtest bank 5's vault floor with students (12).
3. Decide between look and speed on the slowest laptops (11).
4. Write more recall, build and evaluate questions (15).

![Vault open and the player down](qa-audit/vault-open.jpg)
