# Performance record

Numbers measured on a developer laptop (Apple silicon, Node 24), recorded per phase so regressions are visible. Targets from `docs/backend.md`: **server tick < 15 ms at 100 players**, **< 4 KB/s per client**, no per-tick garbage pile-up.

Tools: `npm run load:bots -- --players 60,100,200 --seconds 20` (in-process, no network) and `npm run load:bots -- --mode socket --players 100 --url ws://localhost:8090/ws/game` (real WebSocket clients against a running server; read `GET /metrics` while it runs).

Bench map: a 640 m square with ~270 building boxes, spawns spread over it (`server/src/loadtest/benchMap.ts`); bots wander, 30% sprint, 10% hold fire.

## Phase 6.3 — baseline, before any optimisation
Every client is sent every player at 20 Hz in float32 (20 B per entity), one allocation-heavy snapshot per client per tick.

### In-process (simulation + encoding, no sockets)
| players | tick mean | p95 | p99 | max | KB/s per client |
|---|---|---|---|---|---|
| 60 | 0.61 ms | 0.79 | 0.93 | 1.04 | 24.6 |
| 100 | 1.15 ms | 1.39 | 1.52 | 1.65 | 40.8 |
| 200 | 3.28 ms | 3.83 | 4.21 | 7.53 | 81.0 |

### Real server, 100 socket bots on the same machine
| metric | value |
|---|---|
| tick p50 / p95 / p99 / max | **9.6 / 12.7 / 15.3 / 19.1 ms** |
| bandwidth | 4.1 MB/s total, **40.9 KB/s per client** |
| snapshots | 20 per client per second |
| client round-trip p50 / p95 | 0.3 / 9.1 ms |

### What this tells us
- **Simulation is cheap** (about 1 ms for 100 players). The expensive part is **sending**: with real sockets the tick is ~8 ms slower because ~2000 snapshots per second are written to 100 sockets from inside the tick.
- **Bandwidth is 10× over target** (41 KB/s vs 4 KB/s) because everyone receives everyone at the full rate. This is what Phase 6's interest management, delta and quantisation (6.5, 6.6) attack, and it is also what brings the tick time down.
- 200 players is ~4× the bytes of 100 per client (quadratic): hopeless without area-of-interest.

## Phase 6.4 — spatial grids
Static colliders are bucketed in an 8 m grid (`shared/src/world/ColliderGrid.ts`); `stepBody` and every ray (shots, camera) look only at nearby boxes. Players get a `SpatialGrid` for the interest management in 6.5. Property tests check the grid against a brute-force scan on thousands of random rectangles and rays.

| players | tick mean before → after | p99 before → after |
|---|---|---|
| 100 | 1.15 → **0.67 ms** | 1.52 → 1.06 ms |
| 200 | 3.28 → **2.30 ms** | 4.21 → 3.34 ms |

The gain grows with the number of boxes: this bench map has ~270; the real city will have 500–1000.

## Phase 6.5 — area of interest and tiered rates
(Ranges below are the 6.5 values; 6.9 tuned them to 60/120/200 m and 30 players.) Each client now gets itself every tick plus only the other players its interest policy says are due: within 60 m every tick (20 Hz), within 150 m every 2nd (10 Hz), within 250 m every 4th (5 Hz), beyond that nobody; at most 40 others, nearest first. Newcomers in range are sent immediately. Shots are delivered only to players within 250 m of the shooter or the impact; kills, joins and leaves stay global. Ranges and rates are settings (`interestSettingsSchema`). The client draws players it hears about less often further behind (1.5 update intervals) so they still move smoothly.

| players | KB/s per client before → after | tick mean |
|---|---|---|
| 100 | 40.8 → **5.8** | 0.67 → 1.28 ms |
| 200 | 81.0 → **11.3** | 2.30 → 4.03 ms |

Bandwidth falls ~7×; the tick cost rises a little (distance sorting per viewer), which 6.7 will claw back.

## Phase 6.6 — delta compression and quantisation
Snapshots carry only what changed for that client: positions as 2 cm int16 (or 3 signed bytes as a delta from the last value that client received), yaw/pitch one byte, flags/hp only when they change, and a standing player costs nothing. The client keeps the same baseline (`SnapshotDecoder`), so no acknowledgements are needed over WebSocket. Removed-from-interest players are listed explicitly instead of timing out. Protocol version 2.

| players | KB/s per client before → after | notes |
|---|---|---|
| 100 | 5.8 → **2.7** | under the 4 KB/s target |
| 200 | 11.3 → **4.4** | close; tuning in 6.9 |

(Compared with the original, 41 → 2.7 KB/s at 100 players.) Tick cost is ~1.4 ms at 100: encoding now compares against baselines, and 6.7 removes the allocation overhead.

## Phase 6.7 — object pools, no per-tick garbage
`load:bots` now reports **garbage per tick** (heap growth around each `Match.step()`, summed) and how many ticks a collection ran in. Baseline before this step: **1,697 KB per tick at 100 players** (5.7 MB at 200), a scavenge every ~17 ticks.

What was allocating, found with V8's sampling heap profiler (`HeapProfiler.startSampling` with collected objects included) and fixed:
- Snapshot building: per-client entity objects, quantise objects, record lists, `Set`s and message objects → pooled entity objects, one reused message, an encoder that compares plain numbers, updates baselines in place and writes into shared scratch memory (only the output bytes are allocated).
- Interest selection: object candidates and a `Set` per viewer → insertion into preallocated typed arrays; counts returned instead of `array.length = 0` (which frees the backing store, so the next tick regrew it).
- Spatial grid: Map keys larger than 2³⁰ were boxed on the heap at every lookup → keys packed into small integers; `for…of` over `Set`s → arrays.
- Shots: a string-seeded generator, target list, pose objects, result objects, a closure and a `Set` per shot → one reseedable integer generator, pooled targets, caller-owned results, no closures; targets come from the grid instead of scanning every player.
- Lag history: two objects per player per tick and `Array.shift` → ring buffers in typed arrays.
- `rayAabb`/`rayCylinder`/`ColliderGrid`: temporary arrays and tuples removed.

| players | garbage KB/tick | ticks with a GC (of 400) | tick mean |
|---|---|---|---|
| 100 | 1,697 → **235** | 43 → **12** | 1.43 → **0.65 ms** |
| 200 | 5,728 → **669** | 52 → **16** | 4.49 → **2.07 ms** |

What is left is mostly the harness's own input objects, one output buffer per client per tick, and short-lived iterators. Message decoding for inputs still allocates (a small array per input message), which is network-driven, not tick-driven.

## Phase 6.9 — tuning and the 60 / 100 / 200 report
### What the real-server runs showed
In-process the whole tick costs ~0.6 ms at 100 players, but on a real server the tick was ~6–12 ms: **every WebSocket send is a system call** (~20 µs each; 100 clients = ~2 ms, and shots and kills were each sent separately to everyone in range, doubling that). Two changes:
1. **Events ride with the snapshot.** Shots and kills are queued per client and sent in the same frame as that client's snapshot (`bundle`, protocol message 0x85): one send per client per tick. Tick p50 at 100 bots on the dense yard fell from 11.6 to 9.0 ms; on the city-sized map it is 5.9 ms.
2. **Interest tuned** from a sweep of range/cap settings (`near 60 m`, `mid 120 m`, `far 200 m`, at most 30 others): same behaviour on screen, ~20% less bandwidth and send work.

### Final numbers
Method: the game server running a match in a worker thread (`MATCH_WORKERS=1 MATCH_MAP=bench MATCH_DUMMIES=0`), driven by real WebSocket bots from the same laptop (so the bots' own CPU use competes with the server; a separate load machine would look better). Bots wander, 30% sprint, 10% hold fire. Tick time is `Match.step()` including all sends, read from `/metrics` after 10 s.

| players | tick p50 | p95 | p99 | KB/s per client | snapshots/s per client | client RTT p95 |
|---|---|---|---|---|---|---|
| 60 | 3.7 ms | 5.2 | 6.2 | 1.8 | 20 | 2.7 ms |
| **100** | **5.9 ms** | **7.8** | **9.1** | **2.2** | 20 | 4.8 ms |
| 200 | 10.5 ms | 12.0 | 16.3 | 3.4 | 20 | 8.7 ms |

- **Targets met at 100 players:** tick p99 9.1 ms (< 15 ms) and 2.2 KB/s per client (< 4 KB/s).
- **60 players:** comfortable.
- **200 players:** bandwidth is under target (3.4 KB/s), tick p95 is 12 ms but p99 is 16.3 ms, slightly over 15 ms. It is a stretch size; the next levers are a second thread per match for sending (not possible with Node sockets today), sending ≤ 30 Hz-equivalent updates less often to far clients, or two 100-player matches. With separate machines for bots the numbers will be better.

### Dense case (everyone in the 120 m sandbox yard)
All players within range of each other, with constant fighting: 100 bots ≈ 7.3 KB/s per client, tick p50 9.0 ms. The interest cap (30) is what keeps this bounded; the real city spreads players out.

### Before / after summary (100 bots, in-process)
| | baseline (6.3) | now |
|---|---|---|
| KB/s per client | 40.8 | 2.2 |
| tick mean | 1.15 ms | 0.5 ms |
| garbage per tick | 1.7 MB | ~0.2 MB |

## Phase 19.1 — re-run on the current code (local only)
Same laptop and method as 6.9, after Phases 7–18 (city, heists, cars, classes, analytics, anti-cheat audits). The cloud run that 19.1 asks for needs machines from the owner (inputs-needed #15); these local numbers stand in until then.

### Real server, socket bots on the same machine (`MATCH_MAP=bench`, read mid-run from `/metrics`)
| players | tick p50 | p95 | p99 | KB/s per client | snapshots/s per client | client RTT p95 |
|---|---|---|---|---|---|---|
| **100** | **1.3 ms** | **1.6** | **5.8** | **2.3** | 20 | 1.5 ms |
| 200 | 3.9 ms | 6.2–23 | 7.7–71 | 3.5 | 20 | 4.1 ms |

### In-process (no sockets)
| players | tick mean | p50 | p95 | p99 | KB/s per client | garbage KB/tick |
|---|---|---|---|---|---|---|
| 100 | 1.0–1.5 ms | 0.9–1.4 | 1.4–2.2 | 2.1–3.1 | 2.3 | ~410 |
| 200 | 2.9–4.9 ms | 2.8–4.1 | 3.6–8.6 | 4.7–22 | 4.0 | ~1100 |

- **100 players meets the target with room:** p99 5.8 ms against 15 ms, 2.3 KB/s per client against 4.
- **200 players:** the typical tick is ~4 ms, but on a shared laptop the tail swings from 5 to 70 ms between runs. A/B runs of the code before Phase 18 swing the same way (anti-cheat audits add no measurable cost and no garbage), so the tail is the machine and garbage collection, not a regression.
- **Garbage per tick has doubled since 6.9** (~200 → ~410 KB at 100 players) as heists, cars and the city were added; at 200 players GC lands in ~10% of ticks. Worth an allocation pass before 200-player classes are offered; tracked for 19.4.
- A clean answer for 200 needs bots on a separate machine (19.1 on cloud hardware).

## Phase 19.2–19.3 — grader under load
`npm run grader:stress -w @heist/server -- --submits 100 --heavy 0.2 [--order mixed|first] [--budget 150]`: 100 players submit at the same instant on the laptop's 7 sandbox processes (2 s limit); "heavy" answers are endless recursive CTEs that only the time limit stops.

| case | ordinary answers p50 / p95 | all done |
|---|---|---|
| 100 ordinary | 6 / 9 ms | 9 ms |
| 80 ordinary + 20 runaways, one queue (before 19.3) | 4 676 / 4 693 ms | 6.6 s |
| same, two lanes, 300 ms first budget | 1 237 / 1 247 ms | 13 s |
| same, two lanes, **150 ms first budget (default)** | **958 / 965 ms** (runaways first: 1 078 / 1 088) | 14 s |

- **Two lanes:** each job first gets 150 ms; past that it is stopped and re-run in a slow lane that may use at most half the processes, with the rest of its 2 s. A runaway costs ordinary answers 150 ms of one process, not 2 s. The slow lane finishes later (runaways are what wait), which is the point.
- What remains is arithmetic: 20 runaways × 150 ms ÷ 7 processes ≈ 0.45 s of fast-lane time, plus restarts (a sandbox process is ready ~115 ms after starting; two ready spares take over at once).
- **Per player:** a player has one Run or Submit being graded at a time (a second is told to retry in 0.5 s), on top of the Run/Submit cooldowns and the wrong-answer lockout; so one flooding client holds at most one process.
- Target: ordinary answers p95 < 1.5 s with a fifth of the class submitting runaways at the same moment, < 50 ms without. Met.

## Phase 19.5 — soak and reconnect chaos
`npm run soak -w @heist/server -- --players 100 --hours 4 --churn 0.05`: a heist match of 100 wandering, shooting, signed-in bots for 4 hours of game time (ticks run back to back, 320 s real), 3-minute rounds, and every game minute each bot has a 5% chance to drop mid-round and rejoin at once.

| | result |
|---|---|
| Game time / ticks / rounds | 4 h / 288 000 / 77 |
| Drops and rejoins | 1 102 / 1 102 |
| Progress lost (banked cash, kills, guns that did not come back) | **0** |
| Heap after a collection, minute 10 → minute 240 | 18.6 → 18.9 MB (flat) |

The tool exits 1 on any lost progress or on heap growth above 20 MB, and a shorter version runs in every CI (`Soak.test.ts`).

## Phase 22.6 — real-device pass (waits for the devices, inputs-needed #9)

How to run it on each device (about 10 minutes):

1. Open the game with `?play` (or a class room) in Chrome, on battery saver off, plugged in.
2. The overlay at the top (on the dev server, or with `?perf` in the address) shows `fps`, `worst` frame time, draw `calls`, `tris`, and the picture level (`fx … @…×`).
3. Settings → Graphics → **Auto**. Walk the street for one minute, then inside Bank 1 (lobby, upstairs, vault) for one minute, then drive a car for one minute. Note the steady fps, the worst frame, and the level the automatic ladder settled on.
4. Repeat with **Low**. If Low is under 30 fps anywhere, note where (calls and tris tell which scene is heavy).
5. Fill in the table and open an issue for anything under the floor.

Targets: 60 fps where possible, **30 fps floor** on the lowest device, on Low.

| Device | GPU | Auto: street / bank / car (fps, level) | Low: street / bank / car (fps) | Notes |
|---|---|---|---|---|
| _to fill_ | | | | |

## Phase 53 — the picture, before and after WebGPU
`npm run look -- --out <folder>` photographs and times ten fixed views (nine in Phase 53) (`client/src/render/cameraSpots.ts`) in Chromium at 1440×900 and 2× pixels. Every frame is waited for until the graphics chip is done, so the numbers are the whole cost of a frame and not the screen's rhythm. Compare runs from one machine only, with nothing else busy: with other programs working, the same view read 28 ms instead of 19.

Machine: MacBook Air M1 (2020), 7-core GPU, 8 GB, on battery. Slower than the minimum machine.

| View | WebGL, bloom + FXAA (p50 / p95 ms) | WebGPU, bloom + upscaling from 1.6× (p50 / p95 ms) | draw calls | k triangles |
|---|---|---|---|---|
| street | 19 / 20.4 | 11.7 / 12.9 | 253 | 546 |
| junction | 18.1 / 21.4 | 11.4 / 12.2 | 207 | 388 |
| golden | 18.9 / 20.4 | 11.9 / 12.7 | 254 | 544 |
| night | 18.6 / 22.1 | 11.2 / 11.9 | 215 | 309 |
| storm | 19.1 / 20.9 | 12.2 / 14.6 | 289 | 442 |
| wetnight | 18.6 / 19.8 | 12.3 / 15.3 | 290 | 445 |
| lobby | 19.3 / 24 | 11.4 / 12.2 | 258 | 522 |
| hill | 16.2 / 17.1 | 9.3 / 11.5 | 172 | 71 |
| pier | 16.4 / 17.4 | 9.2 / 9.7 | 139 | 101 |

**Shaders.** The city's first frame compiles 71 pipelines, and the last is ready about 3 s after the page opens, in a browser that has seen them before (for a first visit see Phase 54). It was 92 and 3.9 s until meshes of a kind shared theirs (`render/sharedShaders.ts`): Three.js gives every bone and instance buffer a number of its own in the shader's text, so each player who joined would have compiled a new set.

**Without a graphics chip** (CI, very old computers) the game draws through WebGL 2 with no effects and no shadows. In Chromium's SwiftShader on the same machine it answers after 7.4 s in the tutorial and 8.0 s in the city; the WebGL engine took 10.3 s and 11.0 s.

Since Phase 66.6 its shaders are made in turns once you play, two new ones a frame, and all at once behind the loading screen. On GitHub's computers one frame of a match had taken 17 s, and the server took the player for gone.

## Phase 54 — light, before and after
Same machine and method as Phase 53, sharpness from 1.6×.

| View | Phase 53 (p50 ms) | Phase 54 (p50 / p95 ms) | draw calls | k triangles |
|---|---|---|---|---|
| street | 11.7 | 17.2 / 18.1 | 236 | 513 |
| junction | 11.4 | 16.4 / 16.7 | 223 | 368 |
| golden | 11.9 | 17.2 / 19.3 | 236 | 513 |
| lowsun (new) | – | 14.5 / 14.9 | 101 | 272 |
| night | 11.2 | 16.2 / 16.6 | 196 | 281 |
| storm | 12.2 | 17.3 / 18.2 | 270 | 412 |
| wetnight | 12.3 | 17.8 / 18 | 271 | 416 |
| lobby | 11.4 | 17.1 / 17.4 | 239 | 488 |
| hill | 9.3 | 14.2 / 14.4 | 292 | 70 |
| pier | 9.2 | 14.7 / 16.6 | 309 | 100 |

This laptop is slower than the minimum machine. Where it cannot keep 60 a second it draws a little less sharply (`SharpnessControl`); the effects stay on.

**A first visit.** A browser that has never seen the shaders needs far longer than one that has them stored, and the numbers above hide it. Measured by changing a number in every shader, so nothing is found in a store (dev server, same laptop):

| | Before | After |
|---|---|---|
| Longest freeze | 17.7 s | 1.3 s, behind the loading screen |
| Frozen in all | 25.5 s | 1.9 s |
| The city is ready, first visit | about 30 s | 9.4 s |
| The city is ready, later visits | – | 6.4 s |
| Longest frame after that | 1.2 s | 50 ms |

## Phases 55 and 56 — night city and weather
Same laptop and method, sharpness 1.6× pinned. Since 55.6 the whole city is drawn in full detail.

| View | Phase 54 (p50 ms) | Phase 56 (p50 / p95 ms) | draw calls | k triangles |
|---|---|---|---|---|
| street | 17.2 | 21.7 / 29.6 | 245 | 843 |
| junction | 16.4 | 21.2 / 23.3 | 239 | 1,031 |
| golden | 17.2 | 21.5 / 23.6 | 245 | 841 |
| lowsun | 14.5 | 17.9 / 19.1 | 105 | 429 |
| traffic (new) | – | 34.9 / 36.7 | 268 | 926 |
| shops (new) | – | 29.3 / 30.7 | 61 | 313 |
| night | 16.2 | 26.9 / 34.4 | 203 | 590 |
| storm | 17.3 | 24 / 26 | 282 | 874 |
| wetnight | 17.8 | 31.2 / 33.4 | 283 | 868 |
| lobby | 17.1 | 21.3 / 25.7 | 247 | 811 |
| hill | 14.2 | 19.5 / 22.5 | 318 | 1,153 |
| pier | 14.7 | 19.2 / 20.3 | 334 | 1,153 |

At the sharpness this laptop settles on by itself (1.08×): street 13.7, shops 15.4, wetnight 18.3, traffic 20.0 ms.

**A first visit.** `node e2e/first-visit.mjs` measures it with shaders no browser has seen (`--warm` for a later visit). By Phase 56 the longer shaders had made it slow: about 24 s until all 106 were ready, and the page opened only then. Now the passes that make the picture go first, then what is in view, and the page opens when those are ready; the rest is made behind the game. Measured with other work running on the laptop:

| | First visit | Later visit |
|---|---|---|
| The city opens after | 12.0 s | 4.2 s |
| Worst freeze before that | 1.8 s | 1.6 s |
| Worst freeze in the game | 0.1 s | 0.1 s |
| Last shader ready after | 14.9 s | 8.5 s |

## Phase 58 — buildings
Same laptop and method, sharpness 1.6× pinned.

| View | Phase 56 (p50 ms) | Phase 58 (p50 / p95 ms) | draw calls | k triangles |
|---|---|---|---|---|
| street | 21.7 | 23.2 / 23.7 | 254 | 587 |
| junction | 21.2 | 24.8 / 25.3 | 253 | 512 |
| golden | 21.5 | 23.5 / 24.2 | 254 | 588 |
| traffic | 34.9 | 39.1 / 42.7 | 275 | 665 |
| shops | 29.3 | 31.1 / 32 | 66 | 283 |
| night | 26.9 | 32.1 / 33.9 | 210 | 449 |
| storm | 24 | 25.8 / 26.4 | 289 | 521 |
| wetnight | 31.2 | 34.5 / 35.5 | 290 | 515 |
| hill | 19.5 | 19.7 / 20.1 | 334 | 311 |
| pier | 19.2 | 19.6 / 20.3 | 350 | 317 |

The traffic view also has the car models of Phase 57 in it. A first visit opens after 11.3 s, a later one after 5.2 s.

## Phase 59 — streets
Same laptop, sharpness 1.6× pinned. macOS was indexing in the background, so the old and the new version were timed in turns.

| View | Phase 58 (p50 ms) | Phase 59 (p50 ms) | draw calls | k triangles |
|---|---|---|---|---|
| street | 23.7 | 27.4 | 252 | 883 |
| night | 29.8 | 35.0 | 214 | 739 |

Of the 3.7 ms by day, the paint on the road takes 1.6 (it is lit a second time over the road below it) and the furniture 1.9. Steam, litter, cables and shop windows are not measurable. The other views, not timed against the old version: junction 26.9, traffic 42.4, shops 32.6, golden 27.6, wetnight 39.5.

For Phase 65: mix the paint into the road's own material, so that the road is lit once.

## Phase 60 — nature and coast
Same laptop, sharpness 1.6× pinned, 60 frames each. Not timed in turns with the old version: the Phase 59 and 58 numbers are from their own runs.

| View | Before (p50 ms) | Phase 60 (p50 / p95 ms) | draw calls | k triangles |
|---|---|---|---|---|
| street | 27.4 | 28.5 / 31.5 | 261 | 1,109 |
| night | 35.0 | 36.7 / 39.4 | 223 | 969 |
| storm | 31.1 | 30.5 / 30.9 | 293 | 1,030 |
| hill | 19.7 (Phase 58) | 24.9 / 29.1 | 320 | 1,359 |
| pier | 19.6 (Phase 58) | 23.5 / 26.1 | 337 | 1,356 |

The grass is 780,000 of the triangles on the hill and on the beach. The first download is 1.1 MB smaller (the old kit) and 1.6 MB larger (four photographs of the ground).

## Phase 61 — people
Same laptop, sharpness 1.6× pinned, 60 frames each, 9 s after loading (so everybody has arrived).

| View | Phase 60 (p50 ms) | Phase 61 (p50 / p95 ms) | draw calls | k triangles |
|---|---|---|---|---|
| street | 28.5 | 30.5 / 33.2 | 281 | 1,225 |
| night | 36.7 | 38.7 / 40.4 | 242 | 1,071 |
| storm | 30.5 | 32.0 / 32.4 | 310 | 1,142 |

Measured in turns with the crowd hidden, it takes 1.5–2 ms with 700 people in the city, and took 3.6 with 300 before two changes: bodies far away follow two bones instead of four, and nobody is drawn who is behind you and further than their shadow reaches. Baking a body took 80 ms at once and is now spread over frames; arriving people show up as 45 ms frames at worst. 18 MB more streams once play has started.

## Phase 62 — action

Sharpness 1.6 on the development laptop, 90 frames each. "Hail" is three bullets every frame into whatever stands there; "blast" is the two seconds after an explosion 5 m in front of you, with its smoke over most of the screen.

| View | quiet (p50 / p95 ms) | hail | blast |
|---|---|---|---|
| street | 32.0 / 34.3 | 31.6 / 32.8 | 48.4 / 50.5 |
| night | 40.3 / 41.5 | 40.2 / 41.0 | 57.9 / 60.1 (before the last saving) |
| storm | 32.6 / 33.3 | 32.7 / 33.3 | 53.1 / 54.5 (before the last saving) |

- Of the blast, smoke is 7–9 ms and flying glass, marks and broken windows about 5 ms. In play the picture gets less sharp for those moments (these runs hold it still).
- Tracing one bullet against the houses takes about 0.1–0.3 ms, and at most ten a frame are traced.
- The guns add 1.8 MB, fetched after play has started; the first load is 24.0 MB of 25.6.

## Phase 63 — banks

Sharpness 1.5 on the development laptop, half of the frames faster than:

| Place | before | after |
|---|---|---|
| lobbies (banks 2 and 5) | 15–18 ms | 20.4 / 24.3 |
| tellers, bank 5 | 15–18 | 21.1 |
| offices (banks 3 and 5) | 15–18 | 21.8 / 23.7 |
| boardroom, bank 5 | 15–18 | 24.3 |

- A furnished bank draws at most about 120 calls and 380 thousand triangles.
- Cups, screens and papers are drawn only on your own storey, and from the street only within 14 m.
- Seen from the spawn without WebGPU the city draws about 1,350 thousand triangles, and the tutorial yard (which has a bank in it) about 230 thousand; the limits in the end-to-end test are now 1,500 and 300.
- The first load is 23.6 MB of 25.6; furniture and pictures (3.0 MB) are fetched after play has started.

## Phase 65 — final check

**One needless cost was large.** The walls, floors and ceilings of all five banks were drawn from top to bottom wherever you stood. Without them, on the 2020 MacBook Air (M1, 7-core graphics, 8 GB; slower than any student's laptop), sharpness 1.6× pinned, on battery and with a file sync running:

| View | Before (p50 ms) | After (p50 / p95 ms) | draw calls before → after | k triangles |
|---|---|---|---|---|
| street | 32.5 | 30.3 / 32.1 | 402 → 232 | 1,226 |
| junction | 32.2 | 30.1 / 31.8 | 389 → 213 | 1,179 |
| golden | 32.6 | 29.7 / 31.1 | 402 → 231 | 1,222 |
| lowsun | 26.2 | 25.4 / 26.2 | 181 → 144 | 1,145 |
| traffic | 47.4 | 43.9 / 45.2 | 445 → 222 | 1,374 |
| cars | 37.2 | 35.0 / 37.4 | 411 → 224 | 1,353 |
| shops | 37.3 | 36.9 / 39.4 | 106 | 858 |
| night | 37.9 | 36.7 / 37.8 | 337 → 198 | 1,069 |
| storm | 35.7 | 30.6 / 31.8 | 496 → 231 | 1,173 |
| wetnight | 42.4 | 39.0 / 40.3 | 495 → 232 | 1,169 |
| lobby | 33.6 | 29.2 / 30.1 | 478 → 264 | 1,302 |
| hill | 28.7 | 24.3 / 26.1 | 487 → 210 | 1,366 |
| pier | 28.6 | 24.3 / 27.3 | 529 → 215 | 1,399 |

These hold the sharpness still. Before the change, at 1.0× street took 21.5, traffic 29.1 and lobby 22.2 ms, and at 0.7×, the lowest step, 18.7, 23.2 and 20.6.

**Memory.** Surfaces, cars and the crowd's poses were kept in ordinary memory after they were uploaded. Letting go of them saves about 540 MB; a match now holds 450–550 MB of its own data there.

**A match** (`?play`, the game server, 60 bots and the database on that same laptop), by the frames the browser showed:

| | fps | p50 / p95 / p99 (ms) | worst |
|---|---|---|---|
| running through the city | 40 | 16.7 / 33.4 / 50.1 | 467, as others arrived |
| shooting | 43 | 16.7 / 33.4 / 33.4 | 100 |
| the SQL menu open | 55 | 16.7 / 16.8 / 33.3 | 167 |
| photo mode | 59 | 16.7 / 16.7 / 33.3 | 33 |
| in the hills | 58 | 16.7 / 16.8 / 33.4 | 50 |

Two later runs, with a car stolen, crashed and driven until it blew up, were slower: 31–43 fps, and 16–27 fps with the battery nearly empty and the file sync taking two cores or more. They are written down here because they happened, not because they say much about the game. No error was logged in any run.

**Still to do on real machines:** the table under Phase 22.6 is empty. A MacBook Pro has from 10 to 40 graphics cores; this laptop has 7.

## Phase 66: sharpness, and what it costs (2026-12-25)
The same MacBook Air, at 1440 × 780 and two pixels per CSS pixel, mean time between frames:

| View | before, 0.7× (lowest) | now, 1.15× (lowest) | before, 1.6× |
|---|---|---|---|
| street | 23.8 ms (42 fps) | 27.2 ms (37 fps) | 33.7 ms (30 fps) |
| night | 24.5 ms (41 fps) | 29.9 ms (33 fps) | – |

One frame of the street, measured alone: about 14 ms cost the same however few pixels are drawn. From 0.7× to 1.15× adds 3.2 ms, and a finished picture of 1.6 instead of 1 pixel per CSS pixel 2.2 ms. That is why the steps below 1.15× are gone: they made the picture soft and won very little.

In a live match (no bots) it settled at 1.34× and 43–49 fps. The laptop was charging from nearly empty and syncing files all the while.

## Phase 68: smooth on the owner's laptop (2026-12-26)
The owner found the game rich but laggy on the same MacBook Air (M1, 7 graphics cores, no fan). Measured in a live match against the game server at 1.15×, 1440 × 780 with two pixels per CSS pixel, on battery, by the frames the browser showed. "Before" already has the first fix, the clouds:

| | mean | p50 / p95 / p99 (ms) | worst | JavaScript, mean |
|---|---|---|---|---|
| running, before | 29.6 ms | – | several hundred ms | 16.9 ms |
| running, after | 17.1 ms | 16.7 / 16.8 / 33.4 | 33 ms | 5.0 ms |
| just joined, standing, before | 25 ms | 16.7 / – / – | – | – |
| just joined, standing, after | 20.9 ms | 16.7 / 33.4 / 33.4 | 83 ms | 7.8 ms |

These are single runs of some 12 s. The laptop slows down as it gets hot: the same view went from 29 to 46 ms within a minute. Short runs are good for comparing, not for promises.

What it was:

| Cause | Cost | Now |
|---|---|---|
| The clouds: the whole sky was drawn every frame, not a strip of it. Three.js ignores `RenderTarget.scissorTest` | 12 of 29 ms | too little to measure |
| Shaders written during play: about 219 in the first 14 s, up to 690 ms in one frame | the freezes | 28, 5 of them over 40 ms, spread out |
| The place of all 1,700 things worked out again for every shadow map | 5–8 % of the processor's time | once a frame, and not for the banks |
| Street furniture behind you, and that of a whole district in the 14 m shadow map | 1–2 ms | not drawn |

**The price:** loading takes 3–4 s longer on that laptop (dev server: 11.6–15.0 s against 8.7–10.6 s).

### The audit after it (2026-12-26)
Every part was profiled first, and only what was proven was changed. Same laptop and settings:

| Cause | Before | Now |
|---|---|---|
| Three to six pictures queued up for the graphics chip, each showing old input (`PictureQueue`) | ready 63 ms after it was begun, among 60 bots | 32 ms, for 3 fps (58 to 55). A hot laptop gains more: 108 to 42 ms |
| Three.js added a matrix to each of the 48 bone reads per point of a body (`ownPicture`) | 6 people close by: 3.3 ms | 1.8 ms |
| The shadow material counted as changed after every cut-out (`keepVersion`) | – | 1.5 ms of JavaScript less among 60 bots, 0.1 ms alone |
| A shader for each mesh in the five vaults (`stillInstances`) | 327 shaders written while loading, 200 of them copies | 54 fewer: about a second |

Looked at and left alone, as it gained nothing: fetching files earlier (loading waits for the processor, not the line), simpler people far away (0.2 ms), passers-by without shadows, one picture waiting instead of two (23–29 fps).

**Not solved:** the built game fetches some 32 MB before play starts, not the 23.6 MB that `npm run size` says. That check takes the guns and most passers-by for fetched later, but they arrive while shaders are still being made. See [backlog.md](backlog.md).

**About the older numbers here:** `npm run look` and `__time()` draw neither the clouds nor the shadow maps again, so the times of Phases 56 to 66 are lower than what a player got. Trust a live match.

## QA audit, 2026-12-25 — the real city, not the bench map
The bandwidth figures above come from `MATCH_MAP=bench`, which has no cars. In the city players play in, each client gets **7.4–7.8 KB/s** at 100 players (budget 4), about 3.3 KB/s of it moving traffic, which is sent at the full 20 Hz to everybody in range. The server tick stays inside its budget (p99 7.2–13.8 ms with 98 socket bots on the same laptop as the server and a browser). Full numbers: [review/qa-audit.md](review/qa-audit.md).

**Fixed on 2026-12-26.** Empty and city cars are sent less often with distance (`CarInterest`), and every car sends only what changed. 98 bots on real sockets in the city, old and new code in turn on the same laptop, on battery:

| | KB/s per client | tick p50 / p99 |
|---|---|---|
| before | 7.5, 7.7 | 11.5, 11.8 / 14.5, 13.5 ms |
| after | 3.9, 4.0 | 11.8, 11.8 / 14.6, 14.7 ms |

`tickBudget.test.ts` keeps the city under 4 KB/s.

**What bloom costs.** Taken out for a moment on the 2020 MacBook Air at 1.6× sharpness, the street went from 32.1 to 30.9 ms a frame and the night from 38.6 to 38.0. It already runs at a quarter of the resolution, so making it cheaper wins next to nothing.

## Phase 69: what a frame is spent on (2026-12-30 and 31)
The same MacBook Air (M1), 1440 × 900 with two pixels per CSS pixel, 1.15×, no server.

**What the street costs.** Each thing switched off and on in turn, in a stopped frame. Measured on the code from before phase 68, so furniture and shadows cost less by now. The parts overlap and do not add up:

| | ms a frame |
|---|---|
| City buildings (620,000 triangles) | 7.5 |
| Pedestrians (about twenty) | 4.4 |
| Light between near things, with the mirrors | 4.2 |
| Street furniture and trees | 4.2 |
| Drawing the shadow maps | 3.4–3.7 |
| Upscaler | 2.7–3.0 |
| Looking up the sun's shadow | 1.3–2.7 |
| Banks | 2.4 |
| Haze | 0.6–1.4 |
| Bloom | 0.5 |

Game logic, physics, sound and HUD are about 1 ms together, on the processor.

**Before and after**, against the end of phase 68. Both builds stopped and timed in turns, seven pairs each (`__time()`, so without clouds and shadow maps):

| | street | junction | lobby | night |
|---|---|---|---|---|
| before | 22.0 ms | 21.9 ms | 21.5 ms | 24.4 ms |
| after | 19.8 ms | 19.6 ms | 20.0 ms | 22.3 ms |
| draw calls | 229 → 216 | 213 → 193 | 261 → 244 | 198 → 183 |

On the hill 1,325,000 triangles became 840,000 (18.6 → 16.6 ms).

**The game running**, standing still, frames drawn a second in three stretches of 4 s:

| | street | junction |
|---|---|---|
| before | 59.9, 58.0, 57.5 | 58.0, 57.5, 55.0 |
| after | 60.0, 60.0, 60.0 | 60.0, 60.0, 59.2 |

**Tried and dropped.** Motion in two channels instead of four: Three.js cannot blend into such a picture.
