# API & Protocol

Types live in `shared/` (zod schemas + TS types); client, server, and admin import from there only.

## WebSocket (game)
Binary frames for high-rate data, JSON frames (`{t, ...}`) for rare messages. First byte = message type.

### Client → Server
| Type | Rate | Payload |
|---|---|---|
| `join` | once | name, matchId?, version |
| `input` | 30–60 Hz batched | seq, move axes, yaw, pitch, buttons bitmask (fire, jump, crouch, sprint, interact) |
| `switch_weapon`, `reload` | event | slot |
| `challenge_request` | ≤1/3 s | ref, rewardKey (e.g. `heal:small`, `vault:bank-3:lock-1`), target? |
| `challenge_run` | ≤1/1.5 s | ref, challengeId, sql (≤5000 chars), answer? (a coding question's program as `answer.code`, ≤10 KB; `sql` is then empty) |
| `challenge_submit` | ≤1/2 s | ref, challengeId, sql, answer? (choices, blanks, a brief's text or a program's `code`) |
| `challenge_hint` | event | ref, challengeId, index (hints are revealed in order; asking again for a revealed hint is free) |
| `challenge_abandon` | event | ref |
| `ping` | 1 Hz | t |

A player not heard from for `idleTimeoutMs` (default 15 s) is dropped. Besides the client's own `ping`, the server sends a WebSocket protocol ping to each joined client every 5 s, and the pong counts as a sign of life. The browser's network layer answers it even while the page's main thread is busy, so a slow laptop that freezes while building the city or compiling shaders keeps its seat. Only a dead connection idles out.

### Server → Client
| Type | Rate | Payload |
|---|---|---|
| `welcome` | once | playerId, matchSeed, config subset, map seed |
| `snapshot` | 5–20 Hz | tick, ackSeq, quantised entities (id, x,y,z, yaw, state bits, hp bucket) — delta vs last ack |
| `event` | event | shot, hit, kill, loot, bank, lock_opened, alarm |
| `challenge` | reply | ref, now, result: `IssueResult` (challenge: id, rewardKey, tier, title, story, schemaSql, tables[name, columns, sampleRows, rowCount], example?{tables[…], output{columns, rows, rowCount}}, columnsMatter, orderMatters, solution? (tutorial rooms only: the reference query), hintCosts[], hintCostMode, expiresAt). `example` is the worked example on separate data (questions.md "Worked example") or a refusal reason |
| `challenge_preview` | reply | ref, now, result: `RunResult` (columns, rows ≤5, truncated; for a program, `tests[]` on the samples) or error feedback / refusal |
| `challenge_result` | reply | ref, now, result: `SubmitResult` (`correct` / `wrong` + feedback + lockedUntil / `locked` / `rejected`). A program's feedback has `tests[]`: a sample shows input, expected, got and stderr; a hidden test only passed and failure (`wrong_output`, `error`, `timeout`, `memory`, `output_limit`, `skipped`) |
| `challenge_hint` | reply | ref, now, result: `HintResult` (hint: index, text, cost, costMode, charged — the game deducts `cost` once when `charged`) |
| `challenge_abandoned` | reply | ref, now |
| `challenge_error` | reply | ref?, now, code `bad_message`, message |
| `scoreboard` | 1 Hz | top N banked |
| `vault_progress` | on change | bankId, locksOpen/total |
| `pong` | — | t |

Challenge replies echo the request's `ref` and carry the server clock `now` (epoch ms); all lockout/expiry times (`lockedUntil`, `retryAt`, `expiresAt`) are server time. Challenge messages are JSON text frames (≤16 kB). For the Phase 4 demo they travel on `ws://<host>:8080/ws/challenge` (player id assigned by the server per connection); They move onto the game connection in Phase 7, when rewards apply to game state (the game socket below carries only movement and combat until then).

Never sent: reference SQL, other players' challenge content.

### Binary layout (built in Phase 5; code in `shared/src/net/codec.ts`)
Little-endian. The first byte is the type. Decoders throw `CodecError` on truncated, oversized, non-finite or trailing data; servers drop the frame, never crash.

| Client → server | Type | Layout |
|---|---|---|
| join | 0x01 | protocol u8, name (len u8 + utf-8, ≤24 B) |
| input | 0x02 | count u8 (1–8), then per command 10 B: seq u16, moveX i8, moveY i8, yaw u16, pitch i16, buttons u8, viewLag u8 (×5 ms) |
| ping | 0x03 | clientTime f64 |

| Server → client | Type | Layout |
|---|---|---|
| welcome | 0x81 | playerId u16, tick u32, tickRate u8, mapId (string) |
| snapshot | 0x82 | tick u32, ackSeq u16, self (x y z f32, vx vy vz i16 in mm/s, flags u16, hp u8, weapon u8 (0 none, else 1 + index in `WEAPON_IDS`), ammo u8, vehicle u16 (the car you drive, 0 on foot), down u8 (simulation steps left on the ground), spare u8 (rounds in reserve), cover u8 (0 none, else 1 + the angle of the wall in 252 steps), lean i8 (cm)), changed count u8, removed count u8, then per changed entity: id u16, change mask u8 (1 pos delta, 2 pos absolute, 4 yaw, 8 pitch, 16 flags, 32 hp, 64 pos delta on the flat: no height byte) + only the fields in the mask — pos delta = 3 × i8, absolute = 3 × i16, both in 2 cm units; yaw u8 (1.4°), pitch i8 (1.2°), flags u16, hp u8 — then the removed ids u16, then cars: changed count u8, removed count u8, per changed car: id u16, change mask u8 (1 pos delta x z i8, 2 pos absolute x z i16, both in 2 cm; 4 yaw u16; 8 steer i8 in 0.01 rad; 16 speed i16 in cm/s; 32 driver u16; 64 state: look u8 = kind index × 16 + variant, health u8 in %, flags u8 (1 traffic, 2 siren, 4 burning, 8 wreck, 16 flat tyres); 128 extra, whichever of these the flags name: with 64 sideways speed i16 in cm/s, with 128 the passengers 3 × u16, with 32 height i16 and climb i16) + only the fields in the mask, then the removed car ids u16 |
| event | 0x83 | sub-type u8 (1 shot, 2 kill, 3 joined: id u16, name, uniform u8 (0 none, else 1 + index in `UNIFORMS`: guard, police, swat), 4 left, 5 punch: by u16, target u16, 6 blast: x y z) + fields |
| pong | 0x84 | clientTime f64, tick u32 |
| bundle | 0x85 | count u8, then per part length u16 + a complete message (usually a snapshot followed by that tick's shot/kill events) |

Buttons: jump 1, crouch 2, sprint 4, fire 8, aim 16, cover 32, reload 64. Flags: crouching 1, onGround 2, alive 4, firing 8, … aiming 256, knocked down 512, reloading 1024, on the phone 2048 (full list: `Flag` in `shared/src/net/gameMessages.ts`). Other players are sent as changes against what *that client* already has (reliable ordered delivery, so no acks): a standing player costs nothing, a walking one ~7 bytes. A new player in range arrives as a full record; `removed` lists players who left the client's area of interest. Positions are int16 × 2 cm (world ≤ ±650 m); both sides keep the quantised values as the baseline. Vehicles carry flag bit 32 and two more int16 (height, climb) only while they are off the flat. Cars are sent as changes too: a new car arrives whole (17 bytes), after that a mask says which fields follow, so a car rolling along costs about 5 bytes (`CarChange` in `shared/src/net/snapshotCodec.ts`). Protocol version 11.

Cars (protocol 4) have their own baseline: a car is sent in full whenever anything about it changed for that client (in range = within `interest.farRange`, plus your own car always), so a parked car costs 16 B once and a moving one 16 B a tick (18 while it slides). The server snaps every car to wire precision after each tick (`quantiseVehicleState`), so the state a driver rewinds to is exactly the server's.

Both sides simulate with the *quantised* yaw/pitch (the client rounds before simulating), so the server replays exactly what the client predicted.

### Quantisation
Position 16-bit per axis relative to chunk origin (≈1.5 cm precision), yaw/pitch 8-bit, hp 4-bit bucket.

## Admin REST (JSON, cookie auth)

All routes below are under the `/api` prefix (e.g. `POST /api/auth/login`), so they never clash with the React UI's page routes. Mutating requests must send the header `x-heist-admin: 1` (CSRF guard; browsers can't add custom headers to cross-site form posts).

| Method | Route | Role | Notes |
|---|---|---|---|
| POST | /auth/login, /auth/logout | — | rate limited |
| GET | /auth/me | any | |
| GET/POST | /questions | teacher+ | filters: tier, topic, enabled, q |
| GET/PUT/DELETE | /questions/:id | teacher+ (delete: admin) | PUT creates a version |
| POST | /questions/:id/duplicate · enable · disable | teacher+ | |
| GET | /questions/:id/versions | teacher+ | |
| POST | /questions/:id/rollback/:v | teacher+ | |
| POST | /questions/:id/preview | teacher+ | `{seeds[], studentSql?}` |
| POST | /questions/import?dryRun= | teacher+ | JSON or CSV |
| GET | /questions/export?format= | teacher+ | |
| GET/PUT | /config/reward-map, /config/settings, /config/combat, /config/tutorial | admin (settings), teacher (pools) | zod validated |
| GET/POST/PUT | /pools | teacher+ | |
| GET/POST/PUT/DELETE | /users | admin | |
| GET | /analytics/questions | teacher+ | |
| GET | /audit | admin | |

Errors: `{error: {code, message, details?}}`, standard HTTP codes.

## Internal
`POST /internal/reload` (game server) — header `X-Internal-Secret`; admin calls after commits.

## Versioning
`welcome` carries protocol version; mismatch → client prompted to refresh.


## JSON messages on the game socket (protocol 3, Phase 7)
Low-rate messages travel as `json` frames inside the binary protocol: client `0x04` and server `0x86`, followed by UTF-8 JSON (at most 24 KB). They may sit in a bundle. Binary input/snapshot frames are unchanged, and any other binary message still has to match its exact layout.

Client → server: the challenge messages (`challenge_request`, `challenge_run`, `challenge_submit`, `challenge_hint`, `challenge_abandon`; see above) and
- `interact { ref, anchor }`: use the map anchor with this id (lift, vault console, safehouse, shop).

Server → client: the challenge replies and
- `interact_result { ref, anchor, result }` where `result` is `{action:'moved', storey}`, `{action:'open_task', rewardKey, target}`, `{action:'open_shop'}` or `{action:'denied', reason}` (`unknown_anchor`, `too_far`, `dead`, `cooldown`, `not_available`).

- `shop_buy { item }` (client → server, `armour` or `ammo`): buy at the counter you stand at. Answer: `shop { offers, armour, armourMax, result? }` with `result { item, ok, reason? }` (`no_cash`, `full`, `too_far`, `dead`, `closed`). Opening a shop sends the same message without `result`.

- `upgrade_buy { upgrade }` (client → server, `banking`, `armour`, `stash`, `intel`): buy the next level at a shop counter with banked cash. The shop window (`shop`) lists `upgrades: [{id, level, max, price?}]` and answers with `upgradeResult { upgrade, ok, reason? }` (`no_cash`, `max`, `too_far`, `dead`, `closed`, `not_ready`).
- `discovery { districts: [id] }` (server → client): the districts this student has explored; the full map keeps the others under fog. Sent on joining and when a new one is explored.
- `job_take { board, kind }` (client → server): take a contract from the board you stand at. F at a board answers `open_board { board, kinds }` (or `open_task` to claim, or `denied` `busy`). A refused `job_take` gets a `notice`. Kinds: `delivery`, `race`, `intel`, `sabotage`, `data_theft`, `escort`; `job` carries `dwell` (0–1) for the two that need time at a console.
- `job { kind, status, targets, index, secondsLeft, reward }` (server → client): the side job in progress (`active`, `claim` when the run is over and the question must be answered, `done`, `failed`). `interact_result` for a board is `{action:'job_started', kind}`, or `denied` with `busy` or `need_car`.
- `approach { mode: 'loud'|'stealth' }` (client → server): choose how to break in; answered by `approach_state { mode }`. A lock cracked quietly sets `quiet: true` on the vault's entry in `vaults`.
- `acts { bank?, act, intel, intelMax, take }` (server → client): where you are in a three-act heist (`setup`, `heist`, `getaway`, `complete`, or `none`). `intel_guards { guards: [{x,z}] }` lists the guards of banks you hold intel on. An intel terminal's `interact_result` is `open_task` with reward `intel:bank-N`, or `denied` with `intel_full`.
- `payout { outcome, bank, total, lines: [{id, amount}], mastery }` (server → client): what a heist came to, shown after every one: `complete` (banked) or `failed` (the take lost). Line ids: `vault`, `ghost`, `intel`, `locks`, `other`, `lost`.
- `story { chains: [{bank, name, fixer, state, step, total, current?, page?}], pages, finished? }` (server → client): how far the student is through the story (`state` is `locked`, `active` or `done`); sent on joining and after every step.
- `scene { id, title, lines: [{speaker, text}] }` and `bark { speaker, text }` (server → client): a story scene to play (skippable, once a match) and a short line from a fixer at a moment in a heist. A challenge's `frame` is the crew's one line above its question.
- `city_query { ref, request, sql }` (client → server): answer a city-database request with SQL. Answered by `city_result { ref, ok, request, reason?, feedback?, waitSeconds?, result? }` (`reason`: `wrong`, `error`, `cooldown`, `unknown`, `busy`, `not_available`, `dead`). `citydb { tables, requests }` lists the live tables and the requests on offer (never their answers) on joining; `intel_pins { pins: [{id,x,z,label?,secondsLeft}] }` is what the student's intel shows on their map now.
- `team { role: 'cop'|'robber' }` (server → client): which side you are on in a cops-and-robbers room, sent on joining. The city database's `trail` table and its three requests are listed only to cops.
- `split_submit { ref, split, part, sql }` (client → server): one squad member's part of a three-part query; answered by `city_result` (`reason` may also be `squad` or `taken`), and the whole squad gets `split_state { split, parts: [{status, by?}], opened? }`. `citydb` also lists `splits` (their parts' prompts, never the answers).
- `killcam { killer: {id, name}, seconds, lastAnswer?: {seconds, rewardKey} }` (server → client, to the player who was put down by another player): the client shows the killer's view for `seconds` and says how long their last answer took (answers older than 10 minutes are not quoted).
- `cheat { ref, challengeId, code }` (client → server): the owner's cheat code (Phase 37), typed to pass the open question. Answered by one `challenge_cheat { ref, now, result }` where `result` is `{ok:true, rewardKey, target}` (passed; the question is recorded as outcome `cheat`, never `solved`) or `{ok:false, reason, lockedUntil?}` (`reason`: `refused` for off / not here / no code set, so a prober learns nothing; `wrong`; `locked`; `limit`; `no_task`). Checked on the server against a hash in settings; duels cannot be passed.
- `cheat_info { combo: string[] }` (server → client): sent on joining only when a pass can work in this room; the key combination (`KeyboardEvent.code` values) that opens the prompt.
- `inside { status: 'call'|'done'|'missed', bank, text, seconds }` (server → client): the inside man rings with a broken query to fix (the client opens the question `inside:bank-N` at once), and later says it was fixed or missed.
- `leaderboard { question, you: {scanned, length}, newBest, class?, global }` (server → client): after a signed-in student solves a write question, where its leanness puts them (`class`/`global`: `{rank, of, top: [{rank, name, scanned, length, you}]}`). `scanned` is an estimate from the query plan.
- `ghost { bank, name, seconds, take, mine, trace: {step, points} }` (server → client): the fastest heist on the bank you have just begun on, to replay beside you; `ghost_result { bank, ghost?, seconds, beat, record }` says how your finished heist compared.
- `police { stars, max, seen?, area?: {x, z, radius} }` (server → client): your wanted level; `area` is where they search while nobody sees you (Phase 44.2).
- `solved { id, what: supplies|health }` (server → everyone): a player earned a gun or ammo, or patched themselves up, so it can be shown (Phase 45.3).
- `witness { seconds }` (server → client): somebody saw your crime and is calling the police.
- `opening {}` (client → server): somebody new asks to start in a getaway (Phase 46.1). Answered by `opening { cash, to? }` when it is on (you are at the wheel; `to` is the safehouse), and by nothing when it cannot be had.
- `crew { bank, stage: inside|pickup|away|done, at, car, missing? }` (server → each member of a squad, when it changes): how far the squad's heist is, where the car should wait and whether one does (46.3). `crew_cut { amount, from }`: you drove the crew home; your share of what `from` banked.
- `stunt { metres, cash, done, of }` (server → client): you landed a jump (47.3). `cash` is 0 for a ramp that has paid this round.
- `arrest { state: holding|broken|arrested, seconds?, lost? }` (server → client): an officer has hold of you, has lost hold, or has arrested you and kept `lost` of your cash.
- `spikes { strips: [{x, z, yaw, length}] }` (server → everyone, on change and on join): strips of spikes on the road.
- `helicopters { list: [{id, x, y, z, lookX, lookZ}] }` (server → everyone, 5 times a second while any flies, once empty at the end).
- `roadblocks { posts: [{x,z}] }` (server → client): where the police have set a roadblock for you, sent only if your intel on the bank you robbed has told you; empty when it is gone.
- `caches { caches: [{id,x,z}], found?: {amount} }` (server → client): the hidden caches this player can see now (near, or revealed by intel); sent when that set changes, and with `found` when they take one.

- `collection { near: [{id,x,z}], found: [{id,title,fact}], total, latest? }` (server → client): the data chips in sight, every chip this student has found with its trivia, and the id of the one just picked up.

The server validates every use: the anchor exists, the player is alive and within its radius (+0.75 m slack) on the same storey, and a 0.75 s per-player cooldown has passed. Anything that fails the shape check is ignored.

- `vaults { vaults: [{id, tier, locks, opened}] }` (server → client): progress of every vault, sent on join and whenever a lock opens. The vault door stops blocking once `opened == locks`; the client swaps its collision map and hides the door.
- `notice { text }` (server → client): a short message for the player, e.g. "Someone opened that lock first."

### Tasks on the game connection
The SQL pop-up uses the same challenge messages as before, now over `json` frames. The game checks every `challenge_request` against its own rules *before* the question system sees it (`TaskRule`, one per reward family). For a vault lock the player must be alive, standing at that vault's console (same storey, within reach), and the reward key must be exactly the vault's next lock (`vault:bank-<tier>:lock-<k>`); otherwise the reply is `{ok:false, reason:'not_allowed'}`. A reward key no rule owns is `unknown_reward`; without a question database it is `unavailable`. A correct `challenge_result` applies the reward (for a lock: opens it, swaps the collision map, broadcasts `vaults`). Each join gets a unique player key (`p<n>`) for the challenge system, so a reused player id never inherits another student's attempts or rate limits.
- `loot { add: [{id,x,y,z,amount}], remove: [id] }` (server → client): cash bags that appeared or vanished (vault spills, deaths and disconnects, pickups). A joining player gets every bag in `add`.
- `purse { carried, banked, speed }` (server → client, to that player): their cash; `speed` is the top-speed multiplier the server applies (the client predicts with it). Snapshot flag `Carrying` (32) marks players with cash so others draw a bag on their back.
- `banking { status: 'started', seconds }` / `{ status: 'done', amount }` / `{ status: 'cancelled', reason: 'hurt'|'moved'|'died' }` (server → client): banking is a channel the server counts down (`bankingSeconds`, default 4). `interact` on a safehouse answers `{action:'banking', seconds}` (or `denied` with `nothing_to_bank`).
- `equip { weapon }` (client → server): hold a gun you own (the number keys 1–5).
- `vehicle { ref, action: 'enter', vehicle }` / `{ ref, action: 'exit' }` (client → server): get into a car (within `enterRange` of its body: an empty one, a squad-mate's free seat, or the wheel of a stranger's going at most `jackMaxSpeed`) or out of yours (above `exitMaxSpeed` you are thrown; otherwise you step out by the driver's door, else the other door, behind or in front, whichever is free of walls and cars). Answer: `vehicle_result { ref, ok, reason? }` with `reason` one of `unknown_vehicle`, `too_far`, `taken`, `dead`, `already_driving`, `not_driving`, `too_fast`, `no_room`. While driving, `input` commands drive the car (moveY throttle/brake, moveX steering, jump = handbrake), Fire shoots only the guns in `driveBy`, and anchors answer `denied`. A car blowing up is the event `blast` (type 6: x y z f32).
- `weapons { weapons: { [id]: WeaponSpec } }` (server → client): every gun's numbers (damage, rpm, range, magazine, pellets, spread, falloff, move spread, aim spread, zoom, recoil); sent on join and to everyone when an admin's change takes effect at a new round. The client paces fire, zooms and kicks the view with these, never with its own defaults.
- `feed { item }` (server → everyone): one line of heist news. `item.kind` is `alarm {bank, tier, lock, locks}`, `vault_open {bank, tier}`, `banked {id, name, amount}`, `wanted {id, name, cash, reward}` or `bounty_claimed {killerId, killer, victimId, victim, reward}`. Ids let the client say "you"; names are for display.
- `tutorial { step }` (server → client, tutorial rooms only): the step the player is on, an index into `TUTORIAL_STEPS` (equal to its length when all are done). Sent on join and whenever it changes. The tutorial is `ws://<host>:<port>/ws/tutorial` on the main server (the lobby port): the same protocol as the game socket, but every connection gets its own private match on map `tutorial`; when every room is busy the socket closes with 4001.
- `bounties { wanted: [{id, name, x, z, cash}], reward }` (server → everyone): who is wanted and where, every `bountyEverySec` while anyone is (once empty when the last one goes), and to a player who joins.
- Input button `Aim` (16, right mouse): aiming down the sights. The server multiplies the shot's spread by the gun's `aimSpread`; the client zooms the view.
- `arms { owned: [id], current }` (server → client): the guns owned this life and the one in hand; sent on join, unlock, equip and respawn. Rounds in the magazine travel in every snapshot (`self.ammo`) because they change with every shot.
- `round { phase: 'playing', endsInSec }` / `{ phase: 'ended', nextInSec, winner, standings }` (server → client): the round clock (the client counts down locally) and the final standings (top 10, `winner` is null if nobody banked) and `awards: [{id, playerId, name, value}]` (only awards somebody earned; ids and wording in `shared/src/config/awards.ts`). Sent on join, when overtime starts, at the end and at the start of the next round.
- `scores { top: [{id,name,banked,kills}], players }` (broadcast every `scoreboardEverySec`) and `standing { rank, players }` (per player, only when their rank or the player count changed).
- Joining after the join window of a round closes the socket with code 4003 ("This round is under way"); between rounds joining is open, and so is a match nobody is in any more, which starts a new round. The sandbox map has no rounds.

## Sign-in and the join ticket (13.5, 13.6)
- `join` (client → server) is now `protocol, name, ticket` (protocol 5). `ticket` is empty when playing without sign-in (development, bots).
- **Account service** (the admin server): `GET /auth/google/login?return=<game url>` → Google; `GET /auth/google/callback` (code, state) sets the `heist_player` session cookie and returns to the game; `GET /auth/player/me`; `POST /auth/player/logout`; `POST /auth/ticket` → `{ticket}`. The last two need the cookie, an allowed `Origin` and the `x-heist-player: 1` header. So do a player's settings, profile and export; browsers send no `Origin` when a page reads from its own site, so for a `GET` without one `Sec-Fetch-Site: same-origin` does.
- **Ticket:** `base64url([playerId, expirySeconds, id, name]).hmac`, valid 60 s, accepted once. The game server verifies it locally with `TICKET_SECRET` (same value as the account service). A bad ticket closes the socket with code 4005; a second connection by the same account closes with 4004. In production a ticket is required (`NODE_ENV=production`, or `REQUIRE_TICKET=1`).
- Environment: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `TICKET_SECRET`, `COOKIE_SECRET`, `GAME_ORIGINS`, `ALLOWED_EMAIL_DOMAINS`. Without the Google pair an admin can paste the client on Settings → Google sign-in (`GET`/`PUT /api/config/google-sign-in`, admins only; the secret is write-only and never audited). Without `GOOGLE_REDIRECT_URI` the redirect is `<the address the sign-in came to>/auth/google/callback`. `GAME_ORIGINS=self` accepts the service's own address as the game page.

## Class rooms (14.5–14.7)
- Account service: `POST /auth/class/join {code}` → `{class:{id,name}}` (records the student); `POST /auth/ticket {classId}` → a ticket whose claims carry the class (members only). Ticket claims are `[playerId, expiry, id, name, classId]`; a room admits only its own class id, open play only `0`.
- Game server: `GET /class/:id` → `{state: 'waiting'|'live', port?, players?, maxPlayers?, mapId?}` (public). `POST /internal/class/:id` (secret) with `{action: start|stop|refresh|end_round|next_round|kick|rename, …}` → `{ok, status}` or `{ok:false, reason: unknown_class|not_live|archived}`.
- Admin API: `/api/classes` (CRUD, `/code`, `/lock`, `/questions`, `/roster`, `/results` (and `/results/:round/replay`), `/live`, `/live/start|stop|end-round|next-round|kick|rename`).
- Closing codes: 4004 already in this match, 4005 sign-in/ticket refused, 4006 removed by the teacher, 4002 silent for too long, 4009 no join within 20 s (the page reconnects with a fresh ticket, up to 3 times). The game page opens its socket only after drawing its first frame, so a slow laptop is not still building the city when the clock starts.
- Coming back (`client/src/net/Rejoin.ts`): after a broken connection (no code, 1001, 1005, 1006, 1011, 1012, 1013 or 4002; also ten pings without a word from the server) the page waits until the lobby and the page itself answer, counts down three to six seconds, spread so that a class does not return all at once, and reloads. The server holds the seat of a signed-in player. It stops after five minutes, or after three returns in three minutes. With any other code it stays out and says why.
