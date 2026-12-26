# Design Principles: OOP, SOLID, Patterns

Rule: use them **where they solve a real problem here**; every use gets a `// Pattern: X — Why: …` comment in code. This file is the master index: *what, where, why, how to extend*.

## 1. Comment convention
```ts
// Pattern: Strategy — Why: each reward type (heal, gun, vault lock) is its own class,
// so adding "armor" later means adding a class, not editing RewardService (Open/Closed).
export interface RewardStrategy { apply(player: Player, ctx: RewardContext): void }
```
SOLID uses: `// SOLID: I (Interface Segregation) — Why: game server only needs read access to questions.`
Perf exceptions: `// Perf: pooled buffer — Why: avoids GC pauses inside the 50 ms tick.`

## 2. OOP map (what is a class)
| Domain object | Responsibility |
|---|---|
| `Match` | owns state, tick, phases |
| `Player` | hp, inventory, cash, current challenge |
| `Bank`, `Vault`, `Lock` | structure and lock progress |
| `Weapon` (+ subclasses/config) | fire rules |
| `Challenge` | one issued question instance (binding, expiry, lockout) |
| `Grader`, `Sandbox` | execute + compare SQL |
| `QuestionSelector`, `VariantBuilder` | choose and instantiate questions |
| `Connection`, `Session` | network lifecycle |

Plain functions: binary codec, RNG helpers, result comparator, math.

## 3. SOLID applied
| Principle | Concrete application |
|---|---|
| **S**ingle Responsibility | `QuestionSelector` picks, `VariantBuilder` builds, `Grader` grades, `FeedbackBuilder` writes hints — four classes, four reasons to change |
| **O**pen/Closed | New reward/weapon/data-generator kind = new class registered in a factory; no edits to existing switch statements |
| **L**iskov | Any `RewardStrategy`/`Weapon`/`DataGenerator` is substitutable; contract tests run against every implementation |
| **I**nterface Segregation | `QuestionReader` (game server) vs `QuestionWriter` (admin); `Clock`, `Rng`, `Logger` as tiny interfaces |
| **D**ependency Inversion | Services take interfaces via constructor (`Grader`, `QuestionReader`, `Clock`, `Rng`); wiring in one composition root per app; tests inject fakes |

## 4. Patterns (planned) — where, why, how
| Pattern | Where | Why it helps here | How to extend |
|---|---|---|---|
| **Strategy** | `RewardStrategy` (HealReward, WeaponReward, AmmoReward, VaultLockReward); row-match strategies in `ResultComparator` (ordered/unordered); param resolvers per `kind` (`server/src/variants/params.ts`) | Rewards and comparison rules change independently; teachers add behaviours through config, devs through one class | Add class, register in `RewardRegistry` |
| **Factory / Registry** | column-generator builders (`server/src/variants/dataGenerators.ts`: serial, pick, int, real, date, bool, text_pattern, fk, const), `WeaponFactory`, `RewardRegistry` | Build objects from DB/JSON specs (`{"kind":"pick"}`) without `switch` in callers; keeps questions data-driven | Register new `kind` |
| **Repository** | `QuestionRepository`, `SettingsRepository`, `UserRepository` (SQLite impls) | Game/admin logic is independent of SQLite; swap to Postgres or in-memory fakes for tests | New impl of interface |
| **Observer / Event Bus** | `MatchEventBus` (`PlayerKilled`, `LockOpened`, `CashBanked`, `ChallengeSolved`) | Scoreboard, killfeed, bounty markers, metrics subscribe without coupling to combat/vault code | Subscribe handler |
| **State** | `MatchPhase` (Lobby→Running→Ending→Results); `PlayerState` (Alive, Dead, InVehicle, SolvingChallenge); `ChallengeState` | Removes giant `if (state==…)` blocks; each state owns allowed actions | Add state class |
| **Command** | Client inputs → `InputCommand` queue (move, fire, interact); admin audit actions | Enables prediction/replay, validation, rate-limiting and logging uniformly | New command + handler |
| **Object Pool** | Snapshot buffers, vectors, projectiles, particles | No per-tick allocation → stable tick time at 100–200 players | Pool per type |
| **Facade** | `ChallengeService` (select→variant→grade→reward) | Match code calls one method; sandbox/worker complexity hidden | — |
| **Adapter** | `SqliteSandboxAdapter` over node:sqlite; `WsConnectionAdapter` over `ws` | Isolates third-party APIs; easy to mock or replace | New adapter |
| **Decorator** | `RateLimitedGrader`, `MetricsGrader` wrapping `Grader`; `withNulls` wrapping any column generator | Add cross-cutting behaviour without touching core grader | Wrap another decorator |
| **Template Method** | `BaseRewardStrategy.apply()` = validate → mutate → emit event; subclasses fill the mutate step | Guarantees every reward emits events and audit consistently | Subclass override hook |
| **Builder** | `VariantBuilder`, `SnapshotBuilder`, `ChunkBuilder` | Multi-step construction with optional parts stays readable | Add step |
| **Strategy (Phase 5)** | `SpawnPolicy`, `CameraRig` (CameraMode), `SnapshotInterpolator` (InterpolationPolicy) | Spawn choice, camera behaviour and blending rules vary by mode; each is a small swappable class | New policy class |
| **Strategy (QA audit)** | `CarInterest` | How often a car is sent is one small rule, tested without a match; `Match` only asks whether a car is due | New rule in `every` |
| **Command (Phase 5)** | `InputCommand` in `shared/src/sim/input.ts` | One value type is sequenced, validated, queued, rate-limited and replayed for prediction | New button bit |
| **Command list (Phase 38)** | `ShutdownStep[]` in `server/src/lifecycle/GracefulShutdown.ts`, handed over by the game server and the admin | The stop order, the timeout and the "keep going after a failed step" rule live in one tested place instead of two entry points | New `{ name, run }` step in a service's list |
| **Adapter / Decorator (Phase 5)** | `GameTransport` (+ `WebSocketGameTransport`, `DelayedTransport`), `PlayerConnection` over `ws`, `InputSampler` over DOM events | Game code sees bytes and commands, not sockets or DOM; latency can be simulated by wrapping | Wrap another transport |
| **Object Pool (Phase 5)** | `Tracers`, `FallenBodies` (40.10) | Fixed set of objects reused for bullet trails and for people who were put down; no allocation mid-fight | — |
| **Object Pool (Phases 41–42)** | `Puffs`, `Sparks`, `Flashes`, `GroundMarks`, `Marks`, `Bits`, `BrokenGlass`, `Casings` | Smoke, sparks, tyre marks, bullet holes and brass: one draw call each, a fixed worst case | — |
| **Facade (Phases 41–42)** | `StreetEffects`, `Gunfire`, `Impacts` | Cars, guns and explosions say what happened; which pools show it stays inside | — |
| **Strategy (Phase 62)** | `Target`: `HouseTarget`, `ShopFronts`, `CarTarget` | Houses, shops and cars keep their shapes in different ways; whoever shows a hit only asks where the bullet meets each of them | — |
| **Decorator (Phase 42)** | `AimAssist` around the gamepad and touch target | Help for thumbs is wrapped round `look`; the adapters and the mouse do not know it exists | — |
| **Interface segregation (Phase 41)** | `CarSystem` with a narrow `CarHost` | Cars are tested against a small fake instead of a whole Match | — |
| **Command (Phase 45)** | `PhoneView`, `Hotkeys` | An app is the name of an action, so a key, a pad button, a touch and the phone end in one handler | One more line in `PHONE_APPS` |
| **Facade (Phases 43–45)** | `StreetLife`, `PoliceScene`, `HackScene` | The game loop passes on events, messages and a frame; which of the crowd, drivers, street furniture, sirens, spikes and stars cares stays inside | — |
| **Strategy (Phase 48)** | `PedestrianPaint` (`PaintedBody`, `RealClothes`) | Painted bodies and people in real clothes are placed, animated and counted the same way; only the colours differ | New paint class, chosen in `bakePedestrian` |
| **Flyweight (Phase 43)** | `PedestrianMesh`, `StreetProps` | A hundred people share one body and one texture of poses; a thousand lamps and trees share nine shapes | New `PROP_KINDS` entry with its shape |
| **Interface segregation (Phase 44)** | `Garage` in `MatchApi` | The police need a car and a seat in it, not the whole car system | — |
| **Facade (Phases 46–47)** | `Moments`, `Outskirts` | The message loop need not know which messages make a big moment, nor the game how many meshes a countryside is | One more case; one more shape |
| **Observer (Phase 46)** | `CrewHeist` on the heist events | Locks, bags and banking know nothing of crews; it follows what a squad does and tells each their part | — |
| **One source of truth (Phase 47)** | `groundAt` in `shared/src/world/ground.ts` | Walking, driving, shooting, the camera and the drawn land all ask the same function, so what you see is what you drive on | New term in `hillAt`, or a `Ramp` |
| **Facade (Phase 40)** | `OwnBody` | The game loop says what happened to you; the rig, facing and camera that show it stay behind one class | — |
| **Command queue (Phase 40)** | `BackgroundLoads` | Assets the game can start without load one at a time after joining, and are retried | `later.add(name, load)` |
| **Singleton (avoided)** | — | Use DI + composition root instead; singletons hide dependencies and break tests | n/a |

## 5. Anti-patterns to avoid
God classes (`GameManager`), anemic everything, premature abstraction (no interface with one impl unless a test fake needs it), deep inheritance, patterns without a "Why".

## 6. Review test
For each pattern in a PR ask: *what breaks or gets harder if I remove it?* If nothing, remove it.
