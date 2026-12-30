# Frontend (client)

Stack: TypeScript, Vite, Three.js, CodeMirror 6 (SQL). No UI framework for the HUD (plain DOM + small helpers) to protect bundle size.

## Budgets
| Item | Budget |
|---|---|
| First load (gz) | play starts within 25 MB (code < 2 MB); up to 300 MB more streams in and is cached |
| Frame rate | 60 fps target, 30 fps floor, on an Apple-chip MacBook Pro or a gaming laptop |
| Draw calls | < 1,500 |
| Triangles on screen | < 5M |
| Textures | city: one texture array (512 px layers, WebP) + a decal sheet; max 2k |
| Audio | < 1 MB total (today 0 KB: every sound is generated in code) |

## Modules
```
src/
  main.ts            composition root: wires dependencies, starts the game state machine
  render/            renderer, camera rig, post-fx (upscaling, bloom), sky light, shadows, near light, reflections, sun rays, haze
  world/             seeded city generator, chunk streaming, bank interiors, colliders
  entities/          LocalPlayer, RemotePlayer, Vehicle, Weapon, Loot
  input/             keyboard/mouse/pointer-lock → InputCommand queue, rebinding
  net/               ws client, binary codec (from shared/), prediction, interpolation
  ui/                HUD, minimap, quick menu, killfeed, scoreboard
  ui/sql/            SQL pop-up (below)
  audio/             sounds made in code, spatial Web Audio, what the game sounds like
```

## Patterns used (why / how) — see design-principles.md
- **State**: `GameScreenState` (Menu, Lobby, InMatch, Results) and `PlayerViewState` (Alive, Dead, InVehicle, Solving) — each state owns which inputs/UI are active.
- **Command**: input becomes `InputCommand` objects with sequence numbers → enables prediction, replay on reconciliation, rate limiting.
- **Observer**: `ClientEventBus` (damage taken, challenge received, kill) so HUD, audio, and camera shake react without knowing each other.
- **Strategy**: `CameraMode` (OnFoot, Vehicle, Spectator), `InterpolationPolicy`.
- **Object Pool**: vectors, decals, tracers, particles, snapshot decode targets.
- **Adapter**: `WsTransport` over WebSocket so tests use a fake transport.
- **Facade**: `SqlPanelController` hides the panel's editor/net/draft details from the rest of the UI.
- **Dependency Inversion**: classes receive `Transport`, `Clock`, `Renderer` interfaces from the composition root.

## Rendering approach ("real-life look, light cost")
- Art direction: stylised-realistic, muted palette, strong lighting, haze for depth.
- City built in code from photographed surfaces (`world/city/building/`), one material and one draw call per block, blocks as stand-ins until their detail is built; preview page `kit.html`. Gameplay never reads art meshes: the layout's boxes do.
- One sun with shadows to 320 m; the shade is lit by the sky's own colours, rooms by their lamps (Phase 54).
- Sky gradient + sun disc; day/night by lerping light, haze, emissive windows/streetlights.
- Post (Phases 53–54): temporal upscaling, bloom, light between near things with contact shadows, reflections and sun rays, worked out at a third of the scene's width and height.
- LOD: chunks are impostors until their detail is built (55.6).
- Characters: ~3k tri rigged student, palette swap; shared skeleton and clips (idle, walk, run, crouch, aim, shoot, reload, hit, death, drive).

## Camera & controls
Third-person over-the-shoulder; pointer lock; WASD, Shift sprint, C crouch (Ctrl too, but on Windows Ctrl+W closes a tab, so the game asks first), Space jump, LMB shoot, RMB aim, R reload, F interact/enter vehicle, **Tab quick menu**, M map. Local player is predicted; remote players interpolated (100 ms buffer).

- **What the body feels** (`render/CameraFeel.ts`, Phase 64.4): the view sways a centimetre with your steps, breathes when you stand, dips when you land, leans into bends and sidesteps, trembles near a car's top speed, and is pushed back by your own shots. It shows only; it never moves where you aim, and with "less motion" on 15% of it is left. The rig follows a crouch and a stair smoothly instead of jumping.
- **Out cold** (`render/DownView.ts`): after the kill-cam the camera rises slowly over where you lie and turns round you until you are back.

- **Photo mode** (`client/src/photo/`, Phase 64.5): L, or Camera on the phone. `PhotoMode` clears the screen, takes the keys and the mouse from the game (`InputSampler.setStill`, `Hotkeys.setPaused`) and gives them to `PhotoCamera`, which flies at most 4 m from your head and never behind a wall, so it cannot be used to spy. Six looks and a background blur; a picture is drawn with every pixel of the screen for twelve frames and saved as a JPEG in this browser, never sent anywhere. The game does not wait: being hit puts the camera away.
- **Looks** (`render/PictureLook.ts`): the last step of `PostFx` sets colour, contrast, tint, darker corners and grain by uniforms, so changing one costs no shader. Play uses the plain look, with corners a shade darker. The blur is a second pipeline made when it is first asked for. Without the picture effects there are neither.

## SQL pop-up (key feature) — built in Phase 4
Non-blocking right-side panel (~46% width on desktop, full screen under 760 px); the world keeps rendering and the player stays vulnerable. Code: `client/src/ui/sql/`, demo page `client/sql-demo.html` (spinning cube + real server).

| Piece | File | Job |
|---|---|---|
| Shell | `SqlPanel.ts` | frame, open / minimise (slim bar) / close, observable state (game can auto-crouch) |
| Controller (Facade) | `SqlPanelController.ts` | the one object the game calls: `start(task)`; owns timer, lockout, hints, drafts |
| Problem pane | `ProblemPane.ts` | story (shared inline-Markdown tokens → elements, never innerHTML), tables with sample rows, **Expected output** (the answer's columns, the rules on names and row order, and an open "Example" with made-up input tables and the output they give), hints |
| Work pane | `WorkPane.ts`, `SqlEditor.ts`, `ResultView.ts`, `TestList.ts` | CodeMirror editor (SQL, or Python for a coding question), Run / Submit / Hint, preview rows, a program's test list and verdicts |
| Task switcher | `TaskSwitcher.ts`, `DraftStore.ts` | header menu of tasks; per-task drafts kept (memory or sessionStorage) |
| Network | `net/ChallengeApi.ts`, `net/WebSocketChallengeApi.ts` | interface + WebSocket adapter (connect on demand, ref matching, timeouts, server-clock sync) |

Behaviour (all decided by the server, shown by the client):
- **Run** = free preview of the first rows, rate-limited. **Submit** = graded. A wrong answer locks Submit for the server-set time ("Locked 8 s"); Run still works so you can fix the query.
- **Hint** button names the next hint's cost before you click it (percent of carried cash or a fixed amount, per the server's `hintCostMode`); hints open in order; the game is told once per first reveal so it deducts the cost.
- **Switch task** asks for a new question (the old one is dropped), while what you typed per task is remembered.
- **Timer** counts down to the server's deadline in the header and on the minimised bar (red under 30 s). Running out costs nothing; the panel says so and offers a new question. Closing the panel abandons the task; minimising keeps it.
- **Keys:** Ctrl/⌘+Enter run, Ctrl/⌘+Shift+Enter submit, Esc in the editor leaves it, Esc elsewhere in the panel minimises (focus returns to the game).
- **Resizable:** drag the panel's left edge (width), the divider between task and editor (split), or the bar under the editor (editor height). Arrow keys on a focused handle nudge it, double-click or Home resets. Sizes are remembered in localStorage. Under 760 px the layout is stacked and the handles are hidden.
- **Icons:** each reward shows a game-icons.net silhouette (CC BY 3.0, see `docs/credits.md`) on a tile whose border colour is the question tier. They appear in the panel header, the minimised bar and the task switcher, which is an icon grid rather than a native select. The reward → icon map is presentation-only, like `labels.ts`.
- **Coding questions (Phase 52.5):** the editor switches to Python (`pythonLanguage.ts`, its own 18 kB gzipped chunk, downloaded the first time a coding question opens, never in the first load), starts from the starter code and indents with Tab. The task shows the sample tests; there are no tables. Run and Submit send the program as `answer.code`. Results come as a list, one line per test: a sample opens to its input, expected output, the program's output and its error, trimmed to the student's own `main.py` lines (`trimTraceback`); a hidden test shows only passed or failed and why. A program's draft is kept apart from a query typed for the same task.
- Hooks for the game: `onSolved({rewardKey, target})`, `onHintCharged(hint)`, `panel.onStateChange(...)`.

Measured size (gzipped, `npm run size`): client code ≈ 266 kB for the demo page (Three.js ≈ 128 kB, panel + CodeMirror ≈ 137 kB) against a 1 MB code budget; the check runs in CI.

## Game client — built in Phase 5
Entry: `client/src/main.ts` (composition root); try it with the server running: `npm run dev:server`, `npm run dev:client`, open http://localhost:5173 (add `?lag=50` for 50 ms each way, `?name=`, `?server=<port>`; `npm run bot -w @heist/server -- 3` adds walking bots).

| Piece | Files | Job |
|---|---|---|
| Map + light | `world/MapRenderer.ts`, `render/lighting.ts` | instanced boxes per kind from the shared map, the sun and its three shadow ranges, haze |
| Input (Adapter, Command) | `input/InputSampler.ts`, `input/PointerLock.ts` | keys/mouse → one quantised `InputCommand` per 60 Hz tick; click captures the mouse; typing in the SQL editor never moves the player |
| Loop | `game/FixedStepLoop.ts` | simulation in fixed 1/60 s steps whatever the frame rate |
| Prediction | `game/LocalPlayer.ts`, `game/PredictedPlayer.ts` | runs the shared movement step locally; on each snapshot rewinds to the server state and replays unacknowledged input; real corrections glide, teleports snap |
| Camera (Strategy) | `render/CameraRig.ts` | over-the-shoulder, pulls in against walls, same pivot the server shoots from |
| Character (Strategy, Factory) | `entities/CharacterRig.ts`, `GltfCharacter.ts`, `characterAssets.ts`, `animation.ts`, `CharacterModel.ts` | people in real clothes (Rocketbox, see "Dressed crew"), shared animation clips cross-faded by motion. `loadCharacters` falls back to the plain figures (Quaternius, CC0: ~5k triangles, 3 draw calls, colours and skin tone painted in the shader by a per-vertex region code; also `?people=plain`), and then to `CharacterModel` (six boxes) |
| Network (Adapter, Decorator, Observer) | `net/GameTransport.ts`, `net/GameClient.ts`, `net/InputBatcher.ts`, `net/SnapshotClock.ts` | binary WebSocket, RTT ping, ~30 input batches/s (a fresh shot or jump goes at once), server-clock estimate that never jumps; `DelayedTransport` adds artificial lag |
| Coming back after a drop | `net/Rejoin.ts`, `ui/hud/PlayPrompt.ts` | says the connection is lost, waits for the server, counts down and reloads; the prompt line also hides "Click to play" while a subtitle or panel shows |
| Remote players | `net/SnapshotInterpolator.ts`, `entities/RemotePlayers.ts` | per-player snapshot buffer drawn 100 ms in the past, blended between real snapshots |
| Combat feedback | `game/CombatFeedback.ts`, `render/Tracers.ts` (Object Pool), `ui/hud/Hud.ts` | own trail drawn at once, others' from server events; hit marker, damage flash, kill feed, death screen. Presentation only |

Shooting practice: the server spawns `sandboxDummies` (default 2) stationary dummies that respawn where they stand; add `?debug` to the URL to draw every other player's server hit-box (green body, red head slice).

Frame budget now: ~37 draw calls and ~65k triangles (shadow pass included) with six characters; bundle ~295 kB gzipped plus ~1 MB of character files (`client/public/characters/`, built by `tools/characters/`). See backlog for the low-detail model plan.

## Testing
Unit (Vitest): codec, interpolation, prediction. UI: Playwright smoke for pop-up flow against a mock server. Perf: scripted fly-through logs fps/draw calls via `renderer.info` (Phase 8+).

## In-game heist UI (Phase 7)
- **Keys:** F uses what is in reach (lift, vault console, safehouse; a prompt shows when something is), Tab opens the task menu ("what do you need?"), 1–5 hold a gun you own. `Hotkeys` handles these one-shot presses (ignored while typing in the SQL editor); movement stays in `InputSampler`.
- **Task menu:** the SQL panel's Switch menu is fed by `buildTaskOptions(situation)` each time it opens: heals (greyed at full health), guns (greyed if owned), ammo refill (greyed if no gun or magazine full) and the next lock of a vault in reach. Greyed items say why. The server re-checks every request, so the menu only saves a wasted round trip. Picking a task switches to a new question; the panel never pauses the world.
- **HUD:** health bar, cash carried and banked, weapon bar (owned guns as icon slots numbered by key, the held one lit, rounds left), interaction prompt, banking progress bar, toasts.
- **World:** loot bags bob in the world, players carrying cash wear a bag on their back (snapshot flag), vault doors are separate meshes hidden when the vault opens, glowing pads mark lifts, consoles and safehouses.

## City art (Phase 8.3)
The generated city (`map.city`, see backend.md "The city") is drawn client side only. Collisions never depend on it.
1. **Plan:** `planCity(layout, BANK_LAYOUTS)` → one `ChunkPlan` per block. A plan is pure data: horizontal `GroundQuad`s and vertical `WallQuad`s. It is seeded from the city seed, so every client draws the same facades. A chunk owns its block plus the streets to its north and west; the last row and column also own the outer ring.
   - **Ground:** asphalt (the chunk minus the block), sidewalk tops at kerb height with kerb faces on both edges, paving in alleys and lots, and marble on plazas and safehouses. All of it uses world-space UVs, so the tiling has no seams.
   - **Road markings:** see Streets.
   - **Plazas:** trees, benches and planters are street props (`planStreet`, see Streets).
2. **Houses (Phase 58):** a plan holds a `HousePlan` for every building: its plot, how many storeys are drawn, its style, which sides look onto a street, where shops stand and what a neighbour hides. See "Buildings" below.
3. **Merge:** `buildBlockGeometry` writes ground, kerbs and houses of a chunk into one geometry. `createCityArt` puts each chunk in a group named `chunk-ix-iz` whose `userData.bounds` holds the ground it covers.

The game starts with plain boxes and swaps in the city when its surfaces have arrived (`hideKitCovered` hides `shell`/`kerb` boxes and the plain ground). If they fail to load, the boxes stay. Preview: `kit.html?city` (whole city) or `kit.html?block=0,0` (one block; Bank 1 is in block 0,0 of the default seed).

## Buildings (Phase 58)
Everything is in `world/city/building/`.
- **Surfaces** (`surfaces.ts`, made by `tools/city/build-surfaces.mjs`): twenty photographs in two texture arrays, one for colour and one for relief and roughness. `Skins` gives a builder the layer and the real size of a surface by its name.
- **One material** (`cityMaterial.ts`) for walls, roofs, roads and glass. Each corner carries a layer and a tint, so a block is one draw call whatever it is made of. It adds dirt in broad patches and streaks. Layers from 50 on are glass; there the tint holds the numbers of the room behind it.
- **Rooms** (`rooms.ts`): what you see through a window is worked out per dot, furniture and all, from two numbers of its own. Homes have sofas, lamps, pictures and curtains; offices have desks, screens and light panels. How many are lit goes by the hour (`roomsAwake`).
- **Styles** (`styles.ts`): one table per kind of house (`walkup`, `painted`, `prewar`, `stucco`, `modern`, `loft`, `shed`, `bank`) and per kind of tower (`glass`, `deco`, `grid`), and which district builds what. A new kind of house is a new row.
- **Builders:** `Face` lets a builder work in metres along, up and out of one side of a house, whichever way it looks. `houseFront.ts` cuts windows into walls, `ironwork.ts` makes railings and fire escapes, `roofs.ts` what stands on a roof, `towerFront.ts` the towers, which step back as they rise.
- **Heights:** `drawnStoreys` adds floors downtown on top of those the server knows. Nobody gets up there, so collisions, bullets and the server's cost stay as they were.
- **Adverts** (`planAdverts.ts`, `Adverts.ts`): billboards on low roofs, lit at night, and old paint on walls that can be seen from open ground. All are SQL jokes for shops that do not exist; one picture and one draw call for the city.
- **Shadows:** a block casts from boxes, plus a flat piece for each cornice, balcony and platform (`CityGeometry.ledges`).
- **Helicopters:** the server flies them at 38 m over a city it knows as low, so `police/SkyWay.ts` leads the drawn one round every block with something taller.
- **Near and far:** `buildHouse(…, fine)` rolls the same dice for both, so a house has the same windows and the same rooms from afar, with a tenth of the triangles.

A trap in the shader: three.js works a value out where it is first used. If that is inside one branch of a `select`, the other branches read zero. The material therefore adds up weighted parts.

## Streets (Phase 59)
- **What lies on the ground** (`world/street/paint/`): `paintSheet.ts` draws thirty small pictures once (arrows, lids, drains, cracks, tar, oil, tags) with a height map beside them; `planPaint.ts` lays them out for the whole city from its seed, as pure data; `StreetPaint.ts` makes one mesh of it. The order in the plan is the order they lie in: a patch, its cracks, the paint, a lid. Paint wears off where wheels roll.
- **Traffic lights** (`world/street/signs/`): the server lets cars go by `signalAt` in shared, a rule of the match clock alone. `phaseOf` turns that rule into one number per signal, and the shader lights the right lamp from it and the clock, so no signal needs a message. While a junction clears, the side that just had green shows amber. `STOP_LINE` in shared says where the line is; the client paints it and the server's cars stop at it.
- **Overhead** (`world/street/overhead/`): poles and power lines in the old town, the docks and the heights, strings of lamps over the market's streets. A cable is thinner than a dot on the screen a few metres away, so the shader never lets it get thinner than half a dot, or it would flicker. Each string is one light in the light grid.
- **In the air** (`world/street/air/`): `Steam.ts` rises from every third lid, `Litter.ts` keeps five hundred pieces of paper and leaves in a square around the camera that stop and go with the gusts. Both work out where things are from the clock, in the shader. Rain holds the litter down; *less motion* stops it.
- **Furniture** (`world/street/furniture/`): each kind is one shape made in code (`propShapes.ts`), every piece with its colour, whether it is metal or glass, and whether it glows; one material reads that from the corners. `StreetProps` draws what is near, one draw call a kind. A bus shelter stands at one side of every third block, always with its sign.
- **Shops** (`ShopFronts.ts`, `shopGoods.ts`): the room behind the glass has walls to match the sign: books, clothes on rails, a counter with a menu, machines, tools on hooks, heaps of fruit, pictures.
- **Names and signs** are cells of one sheet (`signSheet.ts`); each post carries the cell it shows.

## Nature and coast (Phase 60)
`world/nature/` grows what is green, `world/outskirts/` has the land and the sea.
- **Wind (`render/wind.ts`):** one wind for everything. `blow` runs once a frame; `swayAt(place, far, tremble)` says how much something there leans: gusts travel over the land, a storm blows harder, and with less motion it is still.
- **Trees (`growTree.ts`, `leafSheet.ts`, `treeMaterial.ts`):** plane, maple, pine, palm and bush, grown from a fixed seed: trunk, limbs, twigs, and cards with a handful of leaves each. The leaves are drawn in code. Each kind has three shapes (up to 38 m, up to 120 m, beyond), and each tree its own height, turn and green. They are street props, so a car still knocks them over. A corner carries how far the wind bends it and how much it trembles.
- **Land (`landMaterial.ts`):** photographs instead of plain colours, in the same texture arrays as the city: turf, bare earth in patches, rock where it is steep, sand, asphalt, paving. Which one a corner has is in `aGround`. Until the photographs arrive the land has its plain colours.
- **Grass (`Grass.ts`):** 52,000 tufts of five blades in a square of 50 m that goes with the camera; the graphics chip places them. A small map says how high the land is and where grass grows. It is drawn in 64 patches, and only those in view and near enough to show. It is not drawn in the city.
- **Sea (`sea.ts`, `shore.ts`):** a net, fine near the beach, that really rises and falls: waves crowd together as it gets shallow, steepen, and break into foam. `shore.ts` holds the clock of the waves for both sides: how far each runs up the sand, the foam it leaves, and how wet the sand stays. A storm makes the waves higher.
- Only to look at: nobody is slowed by grass or carried by a wave, and the server knows none of it.

## Streaming and LOD (Phase 8.4)
`CityStreamer` (`CityRenderer.ts`, Proxy) draws only what the camera needs:
- **Detail range:** 110 m in full detail; `primeRange` (90 m) is what must be ready before the first frame.
- **Beyond it** a chunk shows its stand-in: the same houses, windows and rooms without frames, reveals and bars. All of them together are under 400,000 triangles, and they are built at the start. Only plain boxes cast shadows (`SHADOW_ONLY_LAYER`).
- **Draw range:** 1,400 m, so the whole city is in view (54.5).
- **Building detail:** a chunk's detail is built on demand, at most one per frame, and kept afterwards.

A city without country round it (`outskirts: 0`) gets a ring of houses 20 m deep just outside its wall, facing in (`planCityEdge`), and the wall boxes are hidden.

**Round the city (Phase 47, `world/outskirts/`):** `terrain.ts` makes the land as four meshes, its heights from the same `hillAt` the ground is driven on and its grid lined up with the road edges, so roads are part of it and nothing overlaps. `FarShore.ts` is another city across the water with a suspension bridge, boxes with painted windows in one draw call (58.7). `shapes.ts` has the pier, ramps, lane lines, fence and parasols; `planCountry.ts` places trees, lamps and benches, which are street props like those in the city. About a dozen draw calls and under 130,000 triangles, the grass not counted. How land, grass and sea look: "Nature and coast".

**Dressed crew (Phase 48):** players are six people in real clothes from Rocketbox (5,000–5,700 triangles, 1,500 far away, 2–3 draw calls; 3.2 MB for all six and their clips). The plain figures they replaced (0.8 MB) are not downloaded unless these fail. Players choose their person in the wardrobe (`person` in their look; `RemotePlayers.setLooks` and `beMyself` change the body); for those who have not, the player number picks one, and your own body becomes that person on joining (`OwnBody.become`), so you look to yourself as you look to others. They are on the same skeleton, so `GltfCharacter` drives them unchanged; clips their file has (idle, walk, jog, sprint, rifle arms, a seat) replace ours by name, the rest are ours. `ArmReach` (two-bone inverse kinematics) keeps the left hand on a long gun. On a motorbike `RidingReach` slides them up the seat, bends the back until both arms reach what the seat's `Grip` names (the handlebar, or the driver's waist) and keeps the head up; the right hand leaves it for the gun. `DressedLook` shows what they have earned: the top is dyed where the cloth resembles the garment's own colour (`garment` in the body material, written by the build tool), and bandana, balaclava and party mask are drawn in the head's shader, measured from the tip of the nose, so they fit anybody and cost no draw call (a visor and the red nose are small meshes on the head bone). A material is copied only for who wears something. `dressRehearsal` draws every person and mask once in the first frame, behind the loading screen: without it the first mask anybody put on froze the game for 0.45 s. Passers-by and drivers are others, so nobody in the street looks like a player (see "The crowd"). Bank guards, officers and SWAT (`dressed/law/`, 1.5 MB) are fetched when play has started (`callInTheLaw`), so the first load does not grow; `npm run size` counts them apart. The server says who wears what (`uniform` in the join event, never the name). `inUniform` gives the body; whoever is already standing there is changed on the spot (`RemotePlayers.redress`), and until then, or if the files fail, they look like anybody. `CrowdRenderer.setOfficer` puts an officer at the wheel of patrol cars. Drivers use the recorded seat (`SEAT`), lowered to fit under the roof, legs folded up to the car floor.

**Bodies (Phase 61):**
- `FootPlant` stands each foot on the ground that is there: it asks the same boxes a falling body does (`MapObstacles`), sinks the hips until the lower foot reaches, bends the knees, and lets the body climb a step instead of jumping onto it. `Gaze` turns neck and head to where a player looks, which the server sends for everybody. Both are layers over the clips like `ArmReach`, undone before the mixer runs, and are left out for bodies drawn far away. `character.html?pose=step` shows them.
- `sharpen` gives a body the triangles and textures of its fine copy where it stands, your own first, once play has started. It changes the shared geometry and pictures instead of the body, so nobody loses a pose, a gun or a mask.
- Whoever is put down falls as a body does (`entities/ragdoll/`), pushed the way they were hit.

**Action (Phase 62, `render/action/`):** `StreetEffects` is asked for what happens ("a puff here") and owns the pools: `Puffs` (smoke, dust and fire in one draw call: a ball of cloud noise per puff, lit by the sun, the lamps and the fire under it, thinning out at walls; hot ones glow and cool into smoke), `Sparks` (streaks that bounce), and `Flashes` (shots, fires and explosions as real lights in the light grid). Everything is made on each computer from events already sent. Materials with no motion of their own must use `noMotion()`, or they are not drawn where there are no effects.

**Hits and glass:** `Impacts` is told where a bullet stopped or something blew up. The server stops bullets at plain boxes, so each `Target` (`HouseTarget`, `ShopFronts`, `CarTarget`) is asked where the bullet meets what is drawn there; `traceMesh` finds the triangle in about a tenth of a millisecond, for ten bullets a frame at most. `STUFF` says what each material gives off and what hole it shows (`Marks`, one draw call for all; those on a car ride along with it). Chips and glass are `Bits`. A `Pane` takes a few bullets, then its owner is told to show the window without glass, and `BrokenGlass` leaves splinters in the frame; after 160 broken windows the oldest is whole again. A blast breaks the windows within 15 m and burns the ground. None of this is sent or changes play: a broken window still stops bullets, and somebody who joins later sees it whole.

**Guns:** `GunModel` builds a gun from `gunShapes` (outlines cut out of plate, tubes, wood) or, for the pistol and the sniper rifle, from `guns/guns.glb` once that has come (1.8 MB, after play has started). Each frame `main.ts` asks every body for its shot (`takeShot`) and where its gun is (`gunPlace`), so flash, smoke and brass (`Gunfire.shot`) and the start of the tracer are at the real muzzle.

**The crowd (Phases 43, 61, `world/crowd/`):** 23 people (`STREET`), 6,000 triangles within 16 m and 1,500 beyond, face and clothes on one sheet each. The first four are there from the start; the rest arrive one by one once play has begun, each baked a few milliseconds a frame (`bakeMeanwhile`), because 80 ms at once is a hitch that is felt.
- **Moves:** 23 recorded moves by a man and 23 by a woman (`moves.ts`). `bakePedestrian` works out the skeleton for each of them once, 15 poses a second, into a texture; `PedestrianMesh` carries the skin along in the shader, between two poses and, for a third of a second, between two moves. One draw call for each person and distance. The upscaler is told where the skin was a frame ago, or a turning head leaves a ghost.
- **Clothes:** `PedestrianPaint` is the part of the shader that differs. `PaintedBody` colours by region; `RealClothes` reads their sheet and dyes whole tops and trousers (`dressedRegion`), never skin, hands, shoes or a uniform.
- **What they do:** `CrowdModel` has four lanes on each sidewalk, pairs who talk, people on benches and at bus stops (`places.ts` finds them in the city), and corners where some cross while the light lets them get all the way over. A shot or a car sends all of them running, whatever they were doing. `HeldThings` puts phones and cups into their hands.
- A texture more in that shader was one too many: WebGPU promises sixteen a stage, and lights, shadows, sky and haze take most of them.

`character.html` shows all six, with `?law` the three in uniform and `?people=plain` the plain figures; `&back` from behind; `&clip=<name>&strip=6&side&who=<n>` shows a clip as a row of moments.

**Character LOD:** each character file carries a light `*_LOD` copy of body and hair on the same skeleton (`tools/characters/build-lod.mjs`): 1.5k/1.9k triangles instead of 4.9k/5.7k, with no eyes. `RemotePlayers` switches a player to it beyond 26 m from the camera, and back inside 24 m. `?lowpoly` shows your own player with it.

Preview: `kit.html?city&lod` shows the city as streamed from its centre, with no haze.

## Day and night (Phase 8.5)
- **The clock:** the hour comes from the match clock, so every player sees the same sky and nothing new is sent. `hourAt(serverMs, AtmosphereSettings)` uses `dayMinutes` (30) and `startHour` (9) from `shared/src/config/atmosphere.ts` (defaults only), so a 15-minute round runs from morning into the evening.
- **The sky model:** `skyAt(hour)` (`render/dayNight.ts`, pure) blends keyframes (night, pre-dawn, dawn, morning, noon, a golden afternoon at 16:00 and 17:30, sunset, a pink-violet dusk at 19:20, evening; warmed in 39.9) into a `SkyState`, which holds:
  - the light's colour, intensity and direction (the sun by day; the moon, opposite it, by night; never below 0.25 elevation, so shadows stay finite);
  - the zenith and horizon colours;
  - the exposure;
  - a `night` factor.
  Nights keep at least 0.5 ambient so they stay playable.
- **Applying it:** `Lighting.apply(state)` sets the sun, the sky's colours and the haze (see The light).
- **The dome:** `SkyDome` draws a gradient around the camera with a sun disc and halo by day, and a moon and stars by night. It is one draw call, and ignores the haze.
- **Lit windows:** at night the rooms behind the glass shine; how many are awake goes by the hour (`roomsAwake`).
- **Cost:** the game re-applies the sky only when the hour has moved by 0.005 h (about 10 s of a 30-minute day).

`?at=x,z[,y[,yaw]]` starts the player at a spot (offline, with `?server=1`; a live server puts you back) to look at a place.

`?hour=22` pins the time of day in the game (and in `kit.html`) for screenshots. Overriding `dayMinutes` from the admin is deferred: the client would need to receive it, like the city seed.

## The renderer (Phase 53)
Three.js's `WebGPURenderer` (`render/createRenderer.ts`). A browser without WebGPU, or whose "graphics chip" is really the processor, gets the same scene through WebGL 2 without the effects.
- **Custom looks are node materials** (TSL, from `three/tsl`), never `onBeforeCompile` or `ShaderMaterial`: WebGPU ignores the first and refuses the second. A plain material needs no change; Three.js converts it.
- **Shapes made in the shader** (the crowd's poses, wool over a skull) go in `ShapedStandardMaterial`: `positionNode` runs after the bones and the instance have placed the vertex. Shadows need the same shape in `castShadowPositionNode`.
- **Colours per player** use `wornColour(name)`, read from `userData` of the material being drawn. A uniform of each player's own would compile a shader for each.
- **A point is one pixel** in WebGPU, so particles are instanced quads (`SpriteNodeMaterial`).
- **Shaders are made beside the game** (`shaderQueue.ts`): a thing is left out until its shader is ready. `WarmUp` draws one of every kind of thing ahead of time, shrunk to nothing, so nothing freezes when it first comes into view. The passes that make the picture go first, then what is in view, then `WarmUp`'s. `LoadingView` covers the page until all in view is ready; only then does the player join the match.
- **Measure a first visit** with shaders the browser has never seen. Stored ones hide the cost. `node e2e/first-visit.mjs` does it; run it alone.

## The light (Phase 54)
- **From the sky** (`skyLight.ts`): `scene.environmentNode` gives every surface the sky's colour from the direction it faces, softly for walls and sharply for glass. Tones roll off as on film (ACES) and the exposure follows the hour.
- **The sun's shadows** (`SunShadows.ts`): three ranges round the player: 14 m and 60 m are drawn in turns, one a frame, and 320 m (buildings only) every twelfth. Of the street's furniture only what is near enough to throw a shadow into a range is drawn into it.
- **Rooms** (`rooms.ts`): inside a bank its lamps light you instead of the sky and the sun. Only the nearest bank counts, which keeps it cheap. A power cut dims them.
- **Between near things** (`NearLight.ts`): corners darken and a coloured wall tints what stands by it, within 4 m. Its noise repeats every 4 × 4 dots and is averaged over exactly those, so there is no grain.
- **Reflections** (`reflections.ts`): smooth surfaces look for what they mirror in the last picture, up to 45 m away, and fall back to the sky. Walls seen from the front mirror only a twentieth of the light, so there only the smoothest look.
- **Haze** (`haze.ts`): the distance fades into the sky's own colour behind it. `visibility` is in metres: 2,000 on a clear day, less in rain and storm. Thick fog drifts in banks and hides the sky as well (`skyThrough`).
- **Sun rays** (`SunRays.ts`): along each line of sight, how much of the air the sun reaches. That part glows and the rest is darker.
- All but the sky light, the shadows and the haze need the effects; without a graphics chip they are left out.

## The night (Phase 55)
- **Hundreds of real lights** (`LightGrid.ts`): the street round you is cut into squares of 8 m, each with the 12 lights that count most there, and a pixel looks only at its own square's. Street lamps, headlights, brake lights, sirens, neon and shop windows are all written into it every frame (`shine(grid)`). Give a light `NO_GLOW` if the air round it should stay dark.
- **Light in the air** (`AirGlow.ts`): one square per light, brighter the thicker the haze.
- **Rooms behind windows** (`roomBehindGlass.ts`, `world/city/windowRooms.ts`): the wall's shader follows your look into a box behind the glass, so rooms have depth without geometry. Fewer are lit the later it is.
- **Shop fronts and signs** (`street/ShopFronts.ts`, `ShopSigns.ts`): shops close at night, neon stays on.
- **See-through things** must set `mrtNode = mrt({ velocity: vec4(0) })`, or they wipe out the motion of what is behind them and its edges go jagged.

## Sky and weather (Phase 56)
- **Clouds** (`sky/Clouds.ts`): a layer from 1,000 to 2,700 m of a noise made at the start (`cloudNoise.ts`), lit by the sun through the cloud above. A picture of the whole sky is drawn a strip a frame (48 frames) and the sky blends from one finished picture to the next. `withClouds` lays them over a sky colour, `cloudShade` is their shadow on the ground.
- **Wet ground** (`wetGround.ts`): `letItRain(material)` makes a material darken, shine and hold puddles. Only standing water mirrors the street; damp ground is kept too rough for it (`DAMP`), which saves 8 ms a frame.
- **Rain** (`sky/Rain.ts`): drops hang in the world, not on the camera; splashes land on the first thing below.
- **Lightning** (`sky/Lightning.ts`): worked out from the match clock, so it is the same for everyone. Two flashes a stroke at most and seconds between strokes, far below what is unsafe; reduced motion gets a soft glow.
- `?weather=storm&moment=<ms>` holds the weather's clock at one moment, to look at a bolt.

## Cars (Phase 57)
- **One material for all** (`vehicles/carMaterial.ts`): texture arrays hold twenty models, a layer each. What differs per car (`CarLook`: model, colour, lamps, brakes, damage, who sits in it, burnt) hangs on its meshes and is read as each one is drawn. The files are described in `tools/city/README.md`.
- **Inside:** the cars are closed skins, so what you see through the glass is worked out per dot, as in the rooms of the buildings: seats, dashboard, the driver and who rides along, and the street through the far windows.
- **Damage** follows the car's health: dents are pushed into the body in the shader, at places picked by the car's number, then come scratches, cracked glass and dead lamps. A wreck is burnt black and lies on its nose; its front wheels and bonnet fly off and stay on the road for a while (`CarDebris.ts`, on each computer for itself).
- **Lamps:** headlights are bright at night and dim by day, brake lights follow `BrakeLights.ts` (which also feeds the light on the road, `CarLights.ts`), a taxi's sign is lit at night, and a police car's red and blue lamps take turns with the light they throw (`SirenLights.ts`).
- **Three levels:** about 19,000 triangles close by, 6,000 from 32 m, 1,300 from 95 m.
- `?view=cars` shows a street of them, one dented and one burnt out.

## Post-processing (Phases 8.6 and 53.5)
`PostFx` (`render/PostFx.ts`): the scene with fewer pixels than the screen has → temporal upscaling (which also smooths the edges) → sharpening → bloom → sun rays.
- **Bloom:** a quarter of the screen's width and height, with a high threshold (1.6, brighter than sunlit marble), so only really bright things glow: the sun, lit windows at night, muzzle flashes. Its strength follows the sky's `night` factor, 0.2 by day and 0.8 at night.
- **Upscaler** (`render/Upscaler.ts`): Three.js's `TAAUNode` with our own way of working out a dot. The last picture is read with a curve (Catmull-Rom), so it stays sharp while the camera moves, and a frame counts for a dot only as far as one of its drawn dots lies near it. This picture and the last one change places each frame instead of being copied. Their textures must differ in version, or Three.js goes on reading the first.
- **Crisp edges** (`render/Sharpen.ts`): AMD's RCAS over the upscaled picture, in squeezed light so the sun does not break it, and half as strong on grain. Out-of-focus photographs go without.
- **Surfaces** (`render/mipBias.ts`): every surface reads its picture at the size that suits the finished picture, not the smaller one drawn. It is done once, where shaders are written; a shader with its own `grad` multiplies by `mipStep`.
- **No freezes while you play** (Phase 68): three.js writes the shader of a thing when it is first drawn, 20–100 ms each on the main thread. `WarmUp` draws one of every kind behind the loading screen, which stays until all are done (30 s at most), and what arrives later at most one every 15 frames. Three.js writes one for every `InstancedMesh`, however alike, and for every material that names its own pictures. So furniture and what is in the vaults use `stillInstances`, and people share a material that reads its pictures from the mesh (`ownPicture`). The bank's surfaces share their nodes too and read their numbers from the material's `userData`. Three.js copies that through JSON, which spoils vectors: copy materials with `ShapedStandardMaterial.from`.
- **What you see is new** (Phase 68): `PictureQueue` leaves a turn out while two pictures wait for the graphics chip. Without it a slow chip falls three to six behind, and the game answers late however many frames it draws.
- **What never moves** (`standStill`): the banks' walls, floors and furniture. The scene's places are worked out once a frame, by the loop in `main.ts`, not once for every shadow map.
- **Street furniture** (`StreetProps`): all of it within 60 m, and farther off only what is ahead of the camera.
- **Sharpness** (`render/quality.ts`): pixels drawn per CSS pixel and side: 2, 1.6, 1.34 or 1.15, starting at 1.6. The finished picture never has fewer than 1.6 per CSS pixel. If frames average over 19 ms for 3 s it takes one step down, over 33 ms two steps after 1.5 s; after four good stretches under 17.5 ms it tries one step up, and waits twice as long each time that was too much. The effects never change. The browser remembers the step for the next match. Below 1.15 the picture goes soft and hardly anything is won (docs/performance.md). Without the effects the steps go from 1.6 to 0.7, since there pixels are what costs.
- **Pinning:** `?sharp=<number>` pins the sharpness and `?fx=off` draws without the effects. The player's quality setting pins it too (low 1, medium 1.34, high 2).
- **The camera's view offset belongs to the upscaler** (it shifts the picture by part of a pixel each frame). `ViewAside` uses the film offset.
- **Looking at it:** `?view=<name>` stands at a fixed spot with nothing on screen but the picture (`render/cameraSpots.ts`); `npm run look -- --out <folder>` photographs and times them all.

The overlay shows the pixel ratio drawn, and its draw calls and triangles cover every pass.

## Audio (Phases 8.10 and 64)
Every sound is **generated in code** for now: no files, nothing to download. They are stand-ins, meant to be replaced by recordings.
- **Sounds** (`audio/synth.ts` lists them; `audio/synth/` makes them, a file per family): footsteps on six kinds of floor; a shot per gun, with a crack, a boom and a roll; a bullet passing; an empty case on the ground; crashes, explosions, vault doors, chimes. Loops: a slow and a fast engine, tyres, sirens, the alarm, radio, wind, rain, and the city's own sound. Each is seeded noise, struck notes and filters written into plain sample arrays (44.1 kHz mono). Loops are built so their end runs into their start without a click. All are made once by a worker (`soundWorker.ts`, about 1 s, 23 MB in memory); one that is asked for before it has arrived is made on the spot.
- **Bank** (`SoundBank`, Strategy): turns the samples into Web Audio buffers. A bank that decodes recorded files can replace it without anything else changing.
- **Engine** (`AudioEngine`, Facade): plays a sound where it happens, as each ear hears it (HRTF; the camera is the listener). Sounds without a place (your own gun, chimes, wind) play in your head. Distance and walls make a sound duller, and it arrives as late as sound travels (343 m/s). It skips anything beyond its hearing range and keeps to a voice limit: a louder new sound replaces the quietest playing one. The sum is rounded off at the top, so ten guns at once do not crackle.
- **Places** (`acoustics.ts`): the street, the open country, a bank's halls and its vault each have an echo of their own, made in code. Four times a second the engine asks which place you are in (walls on at least four of eight sides make a street) and whether walls stand between you and what is playing.
- **Start** (`GestureAudio`, Proxy): browsers allow sound only after a click or key press, so sounds go nowhere until the first one. `M` mutes and unmutes (remembered in this browser); `?mute` starts muted.
- **What is heard** (`GameAudio`, Mediator): your gun at once, and a hit tick when the server confirms a hit; other players' guns from where they stand; a bullet that passes within 5 m; cases falling near you. Footsteps for you and players within 28 m are paced by stride (`FootstepTracker`), quieter when crouching, never for drivers; `Ground` knows what is underfoot, room by room in the banks. A newly cracked vault lock rings that bank's alarm for 18 s.
- **Cars** (`CarAudio`): the nearest six running cars have a voice by kind, go up through their gears, roll on their tyres, and sound higher coming than going. A car losing 4 m/s or more at once crashes. Also tyres howling, police sirens and the helicopter.
- **Background** (`Ambience`): traffic behind the houses, birds by day, crickets at night, people talking where people are, the hum of a bank's rooms, wind and rain. `levelsFor` says how loud each is for the place, the hour and the weather. Every 45–120 s a siren passes somewhere far off.
- **Numbers** (`shared/src/config/audio.ts`): hearing ranges, how far each kind of sound stays loud (`reach`: gunshots 18 m, footsteps 3 m), voices, stride, echo, alarm length and ambience. How far a sound carries changes play (you hear a fight two streets away, a sneaking player only up close), so they are config, not client constants.
- **Sound board:** `sounds.html` plays every sound at a chosen distance, to judge them by ear or compare a recording before it replaces one.

**Replacing a sound with a recording:** add a bank that decodes files into buffers for the names it has, falling back to the generated one for the rest, and pass it to `AudioEngine` in `GestureAudio`. Nothing that plays sounds changes. Record the source and licence in `credits.md`.

## Perf pass (Phase 8.11)
Measured in the city (1280×720, headless Chrome on a software GPU, so draw calls and triangles are real but frame rates are not):

| Scene | Draw calls | Triangles | Script per frame |
|---|---|---|---|
| Walking a street, alone (before) | 65 | ~570k | ~1 ms |
| Walking a street, alone (after) | 55 | ~250k | ~1 ms |
| The same with 30 players in view | 175 | ~380k | ~3.5 ms |

Budgets: < 200 draw calls, < 400k triangles, 60 fps on an integrated GPU.
- **Building shadows from outlines.** The shadow pass drew every detailed chunk a second time. Buildings now cast from four plain walls just inside each one, up to its cornice (`buildShadowGeometry`, from `ChunkPlan.casters`), only for chunks near enough to be in the shadow map. The walls have no lid, so roofs are not shaded by their own block, and they write nothing on screen (no colour, no depth), costing one empty draw each. Shadows look the same; the frame's triangles halved.
- **First load:** 6.7 MB (527 kB gzipped code + 6.1 MB of models and textures); 1.5 MB more when play has started. `npm run size` (part of CI) now fails if code passes 2 MB gzipped or code plus assets passes 25 MB.
- **Players:** each remote player costs 2–4 draw calls (light body beyond 26 m, eyes hidden there, gun). The server sends each client at most the nearest few dozen players, which keeps a crowd inside the budget.
- **Finding the fat:** `?perf` adds `__budget()` to the console: triangles in view per top-level part of the scene and how many of them cast shadows (`sceneBudget`).

Not measured here: real frame rates on an integrated GPU. Check on the target laptop with the overlay (fps, worst frame, calls, triangles, quality rung).

## Minimap (Phase 9.6)
`ui/minimap/`: a 180 px round minimap bottom-left, above the health bar, showing 110 m around you.
- **Turning:** it rotates with the camera, so you stay at the centre facing up (when driving, it follows the chase camera). An `N` on the rim marks north.
- **Plan:** drawn once at load from the map's colliders (`drawStreetPlan`): streets, sidewalks (kerb boxes) and the footprints of everything at street level taller than 1.2 m. It works for the city and the test maps alike. Each frame the plan is turned and scaled into the circle with one `drawImage`.
- **Markers** (`markersFor`, pure):
  - **Banks:** every bank is its tier number in a dark disc. A gold ring fills as its vault's locks open, and the disc turns gold when the vault is open. While its alarm rings (18 s after a lock is cracked, `VaultAlerts`) a red ring pulses around it: the bait that draws players to a heist in progress.
  - **Safehouses:** green `S` squares.
  - **Loose cash bags:** yellow dots.
- **Out of range:** banks and safehouses sit on the rim in their direction (`pinToRim`); bags beyond the edge are not shown.
- **Cost:** redrawn at most every 33 ms; a handful of canvas calls.

## Tutorial (Phase 9.8)
`?tutorial` loads the tutorial map and connects to `/ws/tutorial` on the lobby port instead of asking the lobby for a match (`tutorialUrl`).
- **Card** (`tutorial/TutorialGuide.ts`): top-left. It shows the step the server sent, what to do, and the list of steps with the done ones struck through. A toast says "Done: …" as each one completes. The last card has a "Play a real match" button: the mouse is released for it, and it reloads the page without `?tutorial`. Finishing stores `heist:tutorialDone` in localStorage (read and written in try/catch).
- **Beacon** (`tutorial/TutorialBeacon.ts`): a pulsing yellow column and floor ring where the step happens (`TUTORIAL_TARGETS`). The column draws through walls, so the vault console is findable from outside the bank. The minimap shows the same place as a yellow ring (`objectiveMarker`), on the rim when far.
- **Invitation:** on normal pages a "New here? Play the tutorial" link shows while the mouse is free, until the tutorial has been finished in this browser.
- The round clock is hidden in the tutorial.

## Full-screen map (12.2)
M opens the whole map over the game, north up; M (or Esc) closes it. The game keeps running behind it: nothing pauses, and you can still be shot while you look.
- **Shows:** every bank with its name and vault progress ("Metro Capital · 1/3 locks", "OPEN"), the alarm pulse, safehouses, the hospital, wanted players with their names, cash bags (not loose office cash) and you, as an arrow the way you face. A legend underneath.
- **Code:** `ui/minimap/FullMapView.ts` (`fitMap`, `toScreen`, `captionFor`). Marker symbols come from `markerArt.ts`, shared with the minimap, so a symbol means the same on both. The street plan is drawn once.
- **Keys:** sound mute moved from M to **N** to make room.

## Bank interiors (Phase 11)
Banks are dressed instead of drawn as plain boxes. Everything is art from the layout; the colliders do not change.
- **Furniture** (`BankFurnitureArt.ts`, `world/bank/furniture/`): placed from the same list the colliders come from (`placeFurniture`). `pieces.ts` builds what is straight or turned (desks, shelves with their books, tables, columns, doors, rugs, lamps) from the banks' own wood, brass and marble; a storey's pieces are merged by material. `furnishings.ts` loads what is soft or grown (sofas, chairs, plants) and what hangs on walls (paintings, clocks, cameras: `wallThings.ts`) as scanned models, one file of 3 MB fetched after play has started, drawn instanced. A test holds every piece to the size of its collider and makes sure each has a look.
- **Shell and rooms** (`BankShellArt.ts`, Phase 63): built from the bank's compiled boxes by part (`compileBankParts`), one merged mesh per surface per storey.
  - Each side of a wall takes the finish of the room it faces (`rooms`), cut where rooms begin and end. `joinery.ts` runs profiles along it: skirting, panels, a rail and a cornice on plaster and panelled walls; a foot of green marble with a line of brass on marble; bolted strips on steel. Nothing stands out more than 14 cm (`JOINERY.deepest`), because the collider is the wall itself.
  - Floors: marble (its kind by tier, `STONE_FLOORS`) with a dark band and a brass line round the room, wood, carpet, tile, steel. Ceilings: coffers over stone and wood, acoustic tiles over carpet, plates over the vault.
  - `wallSpots` (`wallOpenings.ts`) decides once where windows, pictures and pilasters go. A window is a real hole in the inner face of the outside wall. The outer face is one-sided, so the real street shows behind the glass.
- **Surfaces** (`bankMaterials.ts`, `bankPictures.ts`): thirteen photographs in two texture arrays (3.8 MB, `client/public/interior/surfaces/`), fetched after play has started; until then each shows its average colour. `SURFACES` says what each surface is made of: picture, tint, roughness, and how its stone is cut into slabs. All of them are uniforms of one shader. Every slab shows another part of the picture and lies a hair differently, so a polished floor mirrors the room in pieces. Texture coordinates are metres.
- **Light:** interiors are lit by their lamps (`render/rooms.ts`), with no sun. The lamps hang on a 4 m grid (`CEILING_LAMPS`) on every storey: `roomLight` adds up the four nearest, `roomMirror` finds the one a ray meets, and `ceilingLamps.ts` hangs the panels in the same places, but not over stairs or where a chandelier hangs. What stands close together darkens where it meets (`NearLight`). The map renderer leaves a dressed bank's boxes out (`insideDressedBank`), except solid furniture, whose boxes stand in until the kit arrives.
- **The vault (Phase 63.3; `VaultDoor.ts`, `VaultKeypad.ts`, `vaultFittings.ts`, `vaultAnimation.ts`, put together by `VaultArt.ts`):** each vault's door collider is drawn as a stepped plug of steel, 40 cm thick, in a ring bolted onto the wall, hung on a post inside the vault. Behind glass on both sides twelve bars carry its bolts; a spoked wheel in front and a gear behind turn with them. Round parts are turned from an outline (`metalwork.ts`, `turned`). Cracking a lock turns the wheel, draws that lock's bolts and throws sparks; the last one draws them all and swings the door open in a puff of dust. Art only: the server has opened the door the moment the lock fell. The panel beside it has a screen (red locked, amber while a lock gives, green open) and one light per lock. Inside, every deposit box has its own door and two locks (a few were left open), shelves hold bundled notes (`bankNotes.ts` prints them; they are no country's money) and gold: all instanced, and all inside the colliders of their wall runs. `?vaultdemo` cracks every vault offline.
- **The alarm (63.4, `render/rooms.ts`):** a red lamp turns under every other crossing of the ceiling beams on every storey (`BEACONS`, `beaconSpots`). While the bank you are in rings, its beams sweep over walls, floors, steel and people, and the ceiling lamps dim (`ringAlarm`). It is worked out in the same shader as the room's light, one lamp per place, so it costs no draw call.
- **Lobby and teller hall (11.5, `BankFixturesArt.ts`):** `fixtures` in a layout are art-only fittings the kit has no piece for, built in code: `tellerScreen` (brass posts every 1.5 m with turned finials, glass from 0.35 m above the counter to 2 m so notes pass through, thin bars and a steel tray at each window) and `queuePosts` (turned brass posts every 1.2 m with hanging velvet ropes). Bank 1's ground floor now has a waiting corner (couches, a low table, a rug, plants), a queue in front of the counter, four columns, the lift doors with a lamp, teller chairs and desk lamps, ledger shelves on the back wall, and a security room with two desks and shelves. Solid pieces keep clear of the stairs, the lift and the lines the movement tests walk.
- **Offices and the executive floor (11.6):** storey 1 is open-plan: two rows of four desks with chairs and lamps, files and shelves along the east wall, a meeting table with six chairs and a rug in the front corner, the lift doors and plants. Storey 2 outside the vault is the executive floor: a wood-floored, panelled boardroom (a big round table, eight chairs, a chandelier), couches, a wall of files, and a lounge by the lift. Desks and shelves are solid; chairs, lamps and rugs are not; every solid piece keeps clear of the stairs, lift, console and vault door (the generic clearance test checks it).
- **The street front (11.7, `BankFacadeArt.ts`):** a layout's `facade` (`pilasters`, `lamps`, `atm`, `sign`) is drawn on the +z wall. Engaged marble columns with bases and capitals, a cornice along the whole front, a heavy lintel and jambs round the door, a brass sill, a flush stone doorstep, the double doors propped open against the lobby's front wall, a dark-green plaque with the bank's name in gold capitals (painted on a canvas), two lanterns and a steel cash machine with a green screen. At night the lanterns, plaque and screen brighten with the sky (`setNight`). Art only: it reaches 1.5 m past the wall at most, nothing collides, and the city's reserved site is unchanged.
- **Look by tier (11.9):** a layout's `cladding` (`stone` → `sandstone` → `granite` → `limestone` → `whitestone`) sets its outside stone; the `marble` wall finish (marble with a bronze dado) lines Bank 5's hall and top floor; each bank's `rooms` choose floors and walls (tiled lobby at tier 2, marble from tier 3, wood and panelling above). Banks 2–5 are dressed by `dressing()` in `bank2.ts`–`bank5.ts` from the builders in `shared/src/world/bank/dressing.ts` (`workstation`, `deskRow`, `shelfWall`, `waitingCorner`, `boardTable`), which return plain `FurnitureSpec`s. Their desks and pillars are solid furniture, no longer bare blocks, so what you see is what collides. `dressed.test.ts` checks every dressed bank has rooms, a facade, teller screens, furniture on every storey and a stocked vault.
- **Finishing touches (`BankDecorArt.ts`, `furniture/deskThings.ts`):** a furniture entry with `desk: true` gets a lit screen with accounts, a keyboard and mouse, papers in piles and loose, a mug and a name plate, laid out differently on each desk by its own seed; a soft shadow lies under every standing piece. What is printed (books, papers, keys, the screen) is drawn on canvases once (`bankPrints.ts`). Art only.
- **Doors, jamb, cash (`BankDoorLeaves.ts`, `VaultArt.ts`):** every interior doorway (not a window, not the vault's) gets two panelled leaves hung on its jambs and standing open 60°, alternating which way they swing; art only. 
- **Interior performance (11.10, `BankLod.ts`, `render/mergeByMaterial.ts`, `bankBudget.test.ts`):**
  - **Merging:** `mergeByMaterial` bakes a tree of static meshes into one mesh per material. A storey's furniture (with its lamps and door leaves), fixtures, the facade, the vault's fittings and what lies on desks are merged; scanned furniture is instanced; the shell is split by surface *and storey*; deposit boxes are two draws; the vault door's twelve bolts are one instanced mesh.
  - **Level of detail:** art builders tag groups with `userData` (`bankTier`, `storey`, `fine`, `exterior`) and `BankLod` switches them each frame from the player's position. Nothing inside beyond 40 m, but for the ground floor's walls and floor, which stay to 160 m or you would see through the open door; from the street the ground floor only, and nothing for whoever stands more than 6 m behind the front, where the only door is; inside, the player's storey and one either side for structure and furniture, the player's own storey only for fine detail (windows, desks, fixtures, vaults); the street front is hidden from upstairs. Outside walls and roof are always drawn.
  - **Budget in CI:** `bankBudget.test.ts` builds every bank on the default city with the real furnishings (read from `client/public/interior`), stands at every storey and in every street, and holds one bank's art to `BANK_BUDGET` (120 draw calls, 600k triangles; a bank's outside alone 16 calls). Frustum culling is ignored, so it is a worst case. Raised in Phase 63 from 50 calls and 80k, in step with the limits for a whole frame (docs/performance.md). If it fails, a new piece of art needs merging or a `fine` tag, not a bigger budget.


## Reward icons (12.5)
Which picture a reward shows (pop-up, task menu, weapon bar) is a fixed map from reward to icon id (`gun:smg` → `rifle`; `vault` stands for every vault lock) in `shared/src/config/rewardIcons.ts`. The pictures are the bundled game-icons.net SVGs. The server sends the map in the `world` message on join, and `setRewardIcons` in `ui/icons/icons.ts` applies it; unknown rewards still fall back to the cash icon.

## Settings, accessibility, devices and language (Phase 22)
- **Model:** `shared/src/settings/playerSettings.ts` (zod; look, audio, graphics, keys, access, gamepad, touch, locale). Keys store only what differs from `DEFAULT_KEYS`. `SettingsStore` (Observer) keeps it in `localStorage` and, signed in, on the account (`GET/PUT /auth/player/settings`, newest `updatedAt` wins). `startSettings()` (`settings/bootstrap.ts`) runs on the menu, game, practice and assessment pages.
- **Keys:** the game thinks in actions. `Bindings` maps action → key codes live; `InputSampler` and `Hotkeys` take bindings and also accept actions from a gamepad or touch (`setActionHeld`, `setStick`, `look`, `trigger`).
- **Panel:** `ui/settings/SettingsPanel.ts` only edits the store (Mediator). Esc is reserved and cannot be bound.
- **Accessibility:** CSS sizes are rem; colours are `--c-good/bad/warn/info/accent`. The default palette sets none of them, so the look's `--gx-*` fallbacks (equal to `PALETTES.default`; a test checks) are its colours, and the other palettes override them. Palettes are tested for WCAG contrast and colour-vision distinguishability. `CaptionedAudio` (Decorator) writes captions for sounds that matter. Structural checks use `axe-core` in tests.
- **Devices:** `GamepadAdapter` and `TouchControls` call the same actions as keys.
- **Language:** `i18n/en.ts` is the source (`MessageKey`); `hi.ts` may be partial and falls back per key. Add a string: add it to `en.ts`, use `t('key')`. Question text is not translated (it comes from the database).


## Visual identity (Phase 39)
Menus, HUD, panels, the SQL pop-up, maps and the share card share one look: a crime city at sunset. It takes its mood from open-world crime games and borrows nothing specific from any: no logos, lettering, place names or HUD layout of a real game. The death screen still says "YOU DIED".
- **Tokens:** `ui/style/look.css` (imported once by `entry.ts` and by each preview page) defines the `--gx-*` custom properties. They cover:
  - surfaces: ink, panel, dense and solid panels, lines;
  - meaning colours (`--gx-text/muted/accent/good/bad/warn/info`), each `var(--c-*, fallback)` so palettes still apply, plus washes mixed from them;
  - the sunset gradient and two skyline silhouettes (inline SVG, no requests);
  - type faces, square corners (`--gx-radius` 2px), the amber top bar `--gx-bar` and shadows;
  - motion: `--gx-fast` and `--gx-slow` with the keyframes `gx-rise/fade/slide-in/drop/wipe`.
  Every client stylesheet uses them. `look.test.ts` fails on a `var(--gx-…)` that `look.css` does not define and on a stylesheet with unbalanced brackets.
- **Type:** headings, labels, numbers and buttons use Oswald, condensed and bold, mostly uppercase. It is bundled as two WOFF2 subsets (latin and latin-ext, about 40 KB together, `font-display: swap`) in `ui/style/fonts/` with its OFL licence. Body text stays in the system face. Canvas text (minimap, full map, share card) uses the same face through `MAP_FONT` and `CARD_DISPLAY_FONT`, and the share card paints again once the font has loaded. Nothing is written smaller than 12 px (`look.test.ts` checks the style sheets).
- **Colour:** an amber accent (`#ffa31a`) on near-black glass; green for money and success, red for damage, amber-yellow for warnings and wanted stars, cyan for information. The default palette in `settings/palettes.ts` holds these colours. High contrast and the colour-vision palettes override them as before.
- **Shapes:** square panels marked by a coloured edge (a 3–4 px top bar or left border) instead of rounded cards. The health bar is skewed. Nothing uses `backdrop-filter`, so panels over the 3D view cost nothing per frame.
- **Menus:** the menu pages sit under a sunset gradient with a low sun and two layers of skyline. Menu buttons are rows whose edge lights up and steps in on hover.
- **The city:** a warmer day with a long golden hour (39.9); see Day and night.
- **Motion:** entrances are short (140–320 ms) and animate only opacity and transform. `prefers-reduced-motion` and the game's own less-motion setting (`data-reduced-motion`) turn them off.
- **Previews without a server:** `sounds.html`, `missions.html`, `story.html`, `card.html`, `sql-demo.html` and `kit.html?hour=17`.

## GTA details (Phase 51)
- **Where you are (51.1):** the district in large type and the street under it, lower right, once you have been there a moment. Street names are default data in `shared/src/world/city/streets.ts` (avenues north–south, streets east–west); `placeAt` answers for a point. `PlaceWatch` names a new district at once and a new street only ten seconds after the last card, so crossings do not flicker.
- **The car (51.2):** getting into a car shows its name in the same place (`car.*` in the language files).
- **Cash (51.3):** banked cash is the large green figure; cash on you, which can still be lost, is a smaller amber line under it while you have any. Gains and losses tick under both as +$ or −$; banking moves cash between the two and does not tick.
- **Mission titles (51.4):** a side job starting, or the story's next step, opens with its title in large amber type low in the middle (`MissionWatch`); the step you join on is not announced.
- **Wasted and busted (51.5):** going down shows "Wasted", an arrest "Busted": one large word while the street turns grey and the view creeps in, then the card. Reduced motion keeps the grey and drops the zoom.
All of it is plain DOM over the 3D view with opacity and transform animations only, so the frame budget is unchanged.
