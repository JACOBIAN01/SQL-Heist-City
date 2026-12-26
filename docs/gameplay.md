# Gameplay

All numbers are **defaults**; each lives in `settings` (admin-editable).

## Premise
An empty city, 100 students, 5 banks. Moving, driving and fists are free; everything worth having is behind a lock you out-think in SQL, while everyone else is trying to shoot you.

## Match
100 players (60–200 configurable), 15-minute rounds, random street spawns, a holstered pistol with one magazine, 100 HP, 5 s spawn protection. **Win:** highest **banked** cash at the end (early end if all 5 vaults emptied). Late join in first 3 minutes.

## Banks
| Bank | Floors | Tier | Vault loot |
|---|---|---|---|
| 1 Corner Savings | 3 | 1 | $50k |
| 2 City Trust | 4 | 2 | $100k |
| 3 Metro Capital | 4 | 3 | $200k |
| 4 Grand Reserve | 5 | 4 | $400k |
| 5 Federal Vault | 6 | 5 | $800k |

Lobby → offices (loose cash, minor loot) → vault floor. Stairs and elevators (loud, chokepoint).

## Loose office cash (12.1)
Every other desk in a bank's offices has a small pile of cash on it, laid out again at the start of every round.
- **Amount:** per pile, by the bank's tier (`looseCashByTier`, default $1,000 at Corner Savings up to $4,000 at Federal Vault).
- **Picking it up:** walk over it, exactly like a bag. It is carried, dropped on death and banked like any other cash.
- **No lock guards it**, so it is the first money a player without a gun can find. Next to a vault it is small change.
- It never holds a round open: the early end ("every vault open and its loot gone") waits only for vault bags and dropped bags.
- **Drawing:** a few banded bundles lying still on the desk; it is not marked on the minimap.
- **Where:** `cashOnDesks` in `shared/src/world/bank/dressing.ts` derives the piles from each layout's desks, so moving a desk moves its cash.

## Vault
N locks (default 3); lock *k* tier = min(5, bankTier + k − 1). Solved locks **persist** through death/disconnect. Final lock → door opens → loot bags spawn, anyone can grab. Opening a lock triggers an alarm radius + minimap marker (ambush bait).

## The catch: one brain, three needs
The world never pauses. While the pop-up is open the player stays vulnerable.
| Need | Reward | Default tier |
|---|---|---|
| Heal | +20 / +50 / full | 1 / 3 / 4 |
| Gun | pistol / SMG / shotgun / rifle / sniper | 1 / 3 / 3 / 4 / 5 |
| Ammo | refill current gun | 1 |
| Vault lock | progress to loot | bank-based |

- Switching task discards the question; next request = new variant (panic-switching has a cost).
- Wrong answer: 10 s lockout on that challenge; hints cost cash.
- Run (preview) is free but rate-limited; only Submit counts.
- Pop-up can be minimised to fight; timer continues. Challenge expires after 5 min with no penalty.

## Combat (defaults, config-driven)
| Gun | Dmg | RPM | Mag | Range | Falloff | Job |
|---|---|---|---|---|---|---|
| Pistol | 18 | 300 | 12 | 40 m | from 20 m to 60% | a fair start |
| SMG | 12 | 750 | 30 | 35 m | from 12 m to 50% | close range, keeps its aim on the run |
| Shotgun | 9×8 | 70 | 6 | 15 m | from 6 m to 25% | owns a doorway, nothing past it |
| Rifle | 28 | 450 | 25 | 80 m | from 45 m to 70% | mid range, aimed |
| Sniper | 90 | 40 | 5 | 200 m | none | long sight lines, scoped and still |

Hitscan, headshot ×2. Guns are earned **per life**.

**What sets the guns apart (9.5):** damage falls off linearly from the falloff distance to the minimum share at full range. Spread is the gun's base cone, widened on the move in proportion to speed (`moveSpread` at a sprint: small for the SMG, large for the rifle, crippling for the sniper) and multiplied by `aimSpread` while aiming. Right mouse aims: the view zooms by the gun's `aimZoom` (the sniper's 4× shows a scope and hides your own body), mouse look slows by the same factor, and the character raises the gun. Each shot kicks the view up by `recoil`; pulling it back down is the player's job. The server decides falloff and spread (from the shooter's speed and the Aim button); zoom and recoil are the shooter's view only.

**Tuning:** all of it is in `shared/config/combat.ts` (fixed values since Phase 49); the server sends every client the numbers on join.

> **Sandbox map:** on the sandbox yard everyone still holds the rifle with unlimited ammo (`sandboxWeapon`); heist maps (`unarmedStart`) start every life with fists and a holstered starter pistol (`starterWeapon`, one magazine, number key 1; the tutorial gives none, it teaches earning the first gun). Magazines are finite there: each shot spends a round (a shotgun blast one, all pellets), an empty gun clicks, and `ammo:refill` fills the held gun's magazine; guns are lost on death. Respawn is 5 s at 50 HP with 5 s protection, all from `shared/config/combat.ts`.

**Fists (40.12):** with nothing in hand, Fire punches: 14 damage to the nearest person within 1.8 m in a 90° swing, at most every 0.45 s, through no wall. Thrown at a run it also knocks them down. The server decides every hit (`combat.melee`). The number of the gun in hand puts it away.

**Magazines (42.5):** a gun you earn brings one spare magazine (`spareMagazines`); the starter pistol brings none. R changes it, and so does pulling the trigger on an empty one. It takes `reloadSec` of the gun (1.2 s pistol to 2.8 s sniper), counted by the server; putting the gun away loses a half-done change. Rounds left in the old magazine go back in reserve. `ammo:refill` fills the magazine and the spare.

**Cover (42.2):** Q puts your back to the wall, counter or parked car within reach (1.3 m); Q again, jumping or walking away leaves it. You slide along it (`movement.coverSpeed`) and stop where it ends. Behind something low you crouch, and stand up to aim or fire; behind something high you lean round the end, if you are at one. It is part of the shared movement step (`sim/cover.ts`), so a bullet that misses you on your screen misses you on the server.

**Weapon wheel (42.3):** hold E, point, let go. Guns you have not earned are there too, dimmed. The number keys and the mouse wheel still work.

**Where bullets land (42.1):** dust and a hole in walls and roads, sparks off cars, a puff of cloth off people (no blood), brass on the ground. All of it is made by each client from the shots it already hears about (`Gunfire`). Since Phase 62 the hole fits what was hit, and windows of houses, shops and cars crack and fall out. That is only to look at: a broken window still stops bullets.

**Help with aiming (42.4):** on a controller or a touch screen the view turns at half speed over somebody in sight and, with the gun up, drifts toward them slightly while the stick moves. A mouse never gets any. Settings → Controls switches it off.

**Off your feet (40.11):** a car at run-over speed, a running punch or a fall of about 4 m or more throws you down: you slide, cannot move or shoot, and are up again after 1.6 s (`movement.downSeconds`). It is part of the shared movement step, so your own screen and the server agree.

**Vaulting (40.9):** jumping while moving at a ledge up to 1.6 m (`movement.vaultHeight`) carries you just over its top, if there is room to stand.

## Death & respawn
Drops carried cash as a bag; respawn at the hospital (`respawns` on the map, one bed per spot) after 5 s with 50 HP and the starter pistol; banked cash and vault progress kept. The 5 s spawn protection ends the moment its owner fires (no shooting from behind it). Kill bonus (`killBonus`, default $2,000, setting) goes to the killer's pocket, on top of whatever the victim drops.

## Cash flow
Carrying: visible bag, −10% speed per $100k (cap −30%). **Banking** at one of 3 safehouses (4 s interaction, interrupted by damage). Scoreboard shows banked cash and kills.

## Vehicles (Phase 8)
Sedan (balanced), sports car (fast, fragile), bike (light); enter/exit with F; collision damage; can be shot out; can carry cash bags.

## Engagement levers
Alarm/bounty markers, killfeed, day/night (night = reduced visibility), vault progress on map, round-end awards (see "Round awards"), streak bonuses for consecutive correct answers (see "Progression").

## Tuning
Tier 1 ≈ 30–60 s, tier 5 ≈ 4–6 min. Admin analytics show real medians; teachers retune tiers, not code.

## Vehicles (Phase 8.7)
**Physics:** `stepVehicle` (`shared/src/sim/vehicle.ts`) is shared and deterministic like `stepBody`, so the server can own cars in 8.8 and clients can predict them.
- **Steering:** a bicycle model: yaw rate = speed · tan(wheel angle) / wheelbase. The wheels turn toward the stick at `steerSpeed`, and the full lock shrinks to `highSpeedSteer` at top speed.
- **Pedals:** pressing against the motion brakes first, then drives the other way. Coasting slows the car; Jump is the handbrake.
- **Sliding (41.1):** the tyres can take away `grip` m/s² of sideways speed; a turn that asks for more, or the handbrake above 4 m/s (`slideGrip`), lets the car slide, its nose swinging round faster. Within the grip a car simply follows its nose.
- **Collision:** the car's footprint (an oriented rectangle) is pushed out of map boxes by the separating-axis test.
  - Boxes lower than 0.3 m (kerbs) are driven over.
  - A head-on hit bounces the car back with `bounce` × its speed.
  - A glancing hit scrapes along the wall, losing some speed.

**Running people over (12.3).** A car with a driver hurts anyone on foot it touches (within `runOver.reach` of its body). Damage is `(speed − minSpeed) × damagePerSpeed × mass/1000` hit points, so below `runOver.minSpeed` (5 m/s) a car only shoves, and a fast, heavy car kills a full-health player. One pass is one hit (`hitCooldownSec`). The kill goes to the driver (kills, bounty, feed, awards). Empty rolling cars and people on upper floors are never hit. All numbers are `VehicleSettings.runOver` and the `mass` of each kind.

**Kinds:** the numbers per kind (`sedan`, `sports`, `suv`) are in `VehicleSettings` (`shared/src/config/vehicles.ts`, defaults only).

| | top speed | accel | brake | full lock | footprint |
|---|---|---|---|---|---|
| sedan | 20 m/s (72 km/h) | 7 m/s² | 16 m/s² | 0.6 rad | 4.2 × 1.8 m |
| sports | 26 m/s | 10 | 20 | 0.55 | 4.0 × 1.85 |
| suv | 17 m/s | 6 | 14 | 0.6 | 4.2 × 2.1 |
| motorbike | 29 m/s | 12 | 20 | 0.6 | 2.1 × 0.8 |

**Models (Phase 57):** eight sedans (a taxi and a police car among them), five sports cars, six SUVs, vans and pickups, and a motorbike (`MODELS_FOR`, client; sources in credits.md). A car's variant picks its model and its number its colour. About one parking space in seven holds a motorbike.

**Getting in and out (8.8):** every car belongs to the server.
- **Parked cars:** the city parks about 50 cars along the kerbs (`parkedCarChance` per slot, facing the traffic on that side, clear of the lane spawns). They are back in their spots at the start of each round.
- **Driving:** F next to an empty car (within 1.6 m of its body) gets in; F again gets out where there is room by a door, behind or in front. F at a car the city or a stranger drives takes it: below 5 m/s (`jackMaxSpeed`) the driver is pulled out onto the road. F at a squad-mate's car takes the next free seat. Getting out above 4 m/s is jumping out: you are thrown along the road and lose `bailDamage` health per m/s over it. While you drive, your movement input drives the car on the server, and your client predicts it (`PredictedVehicle`, reconciled each snapshot like on foot).
- **The driver:** sits in the car. Other players do not see the body, but bullets still find it, weakened by the door (`damage.occupantShare`). From any seat you can fire a pistol or an SMG (`driveBy`), 1.6 times less accurately; you cannot use a lift, vault or safehouse from the wheel. Dying or leaving frees the car, which rolls to a stop.
- **Crashes:** cars shove each other: a head-on hit bounces the moving car back and pushes the other.
- **Damage (41.4):** a car has hit points. Losing more than 5 m/s in a knock, and bullets, take some; it smokes below 45 %, and at none it burns for 5 s and blows up. The blast hurts and throws everybody within 8 m who is not behind a wall, damages the cars beside it, and counts as the doing of whoever last hurt the car. Nobody sits through it. A wreck is replaced by a new car at its parking spot after 40 s, once nobody is near. All of it is `VehicleSettings.damage`, decided by the server (`CarSystem`).
- **Motorbikes (41.8):** the fastest thing on the street with the least health; a crash of 9 m/s or more throws everybody off.
- **Drawing:** a car standing still is drawn as one merged mesh (one draw call); a moving one has steering and rolling wheels. Cars further than 110 m are not drawn.

Cars are solid to people on foot: after each movement step a body is pushed out of any car footprint it overlaps (`pushBodyOutOfCars`, shared by the server and client prediction), losing the speed it had into the car. A car rolling into someone shoves them aside, never into a wall (that push is skipped). Bodies on an upper floor (y ≥ 1.4 m) ignore cars. 

## Hearing (Phase 8.10)
Sound is information. Gunshots carry 220 m and stay loud for 18 m, so a fight is heard streets away and roughly where it is. Footsteps carry only 28 m, and crouching makes them a third as loud: sneaking up works. A cracked vault lock rings that bank's alarm for 18 s, out to 160 m, which tells everyone nearby that a vault is being worked. Since Phase 64 walls dull what is behind them, a far shot is heard after it is seen (half a second at 170 m), and a bullet that passes within 5 m hisses on the side it passes. All of these numbers are in `shared/src/config/audio.ts`. Design and code: frontend.md "Audio".

## Alarms, bounties and the feed (Phase 9.7)
- **Alarm:** every cracked vault lock puts a red line in everyone's feed: "ALARM · Metro Capital (bank 3): lock 2/3 cracked". The bank's minimap marker pulses and its bell rings. It says where, never who: the crackers stay anonymous until they carry the cash.
- **Vault open:** the last lock is announced as "Metro Capital vault is OPEN", in gold.
- **Banked:** "Ana banked $30,000", in green.
- **Bounty:** anyone alive carrying **$100k or more** is wanted (`bountyThreshold`).
  - The feed says so ("Ana carries $120,000 · $10,000 bounty"), and the wanted player is told everyone can see them.
  - Every 2 s (`bountyEverySec`) the server posts where every wanted player is to everyone. The minimap shows them as orange `$` diamonds, on the rim when far.
  - Whoever kills a wanted player collects **$10,000** (`bountyReward`) on top of the kill bonus and the cash they drop, and the feed says who claimed it.
  - Banking the cash, or dropping below the threshold, lifts the bounty.
- **Server:** the heist rules publish events on one bus (`HeistEvents`, Observer: lock opened, vault opened, banked, wanted, bounty claimed). `FeedReporter` and `BountyBoard` subscribe or publish there, so later features (round awards, metrics) can listen without touching the vault or banking code.

## Tutorial (Phase 9.8)
A new player opens the game with `?tutorial` (normal game pages show a "New here? Play the tutorial" link until it has been finished once in that browser). Each player gets a **private room**: a small walled yard with Bank 1, a firing range with three targets and one safehouse. The questions are real ones from the database.

| # | Step | Done when (the server judges it) |
|---|---|---|
| 1 | Move | standing within 2.5 m of the marker |
| 2 | Heal with SQL | a heal task solved (you start at 35 HP) |
| 3 | Earn a gun | owning any gun |
| 4 | Shoot | a practice target knocked down |
| 5 | Crack the vault | the vault open (the tutorial vault has one lock) |
| 6 | Grab the cash | carrying cash |
| 7 | Bank it | cash banked |

- Steps are taken in order, but one done early (a gun before the heal) counts when its turn comes.
- A glowing beacon and a ring on the minimap mark where the current step happens. The card ticks steps off, and the last one offers a real match.
- Tutorial heist rules sit on top of the game's own: one lock, $10,000 in the vault, no kill bonus (the targets would hand out cash), and a long round (`TUTORIAL_HEIST_OVERRIDES`).
- **Same questions, solution free (Phase 10.3):** the heal, gun and vault tasks each always ask one fixed question (defaults: `t1-staff-roster`, `t1-big-earners`, `t1-dept-staff`), built from a fixed seed, so every player on every run sees the same tables. The pop-up has a "Show solution (free)" button that shows the query and puts it in the editor, and hints cost nothing. The three questions are fixed in `shared/src/config/tutorial.ts`; a missing or disabled one falls back to a normal pick. Ammo refills are issued the normal way.
- Rooms: at most 40 at once (`maxRooms`), each closed after 30 minutes or when its player leaves. These numbers, the start HP and the fixed questions are fixed values in `shared/src/config/tutorial.ts`; the steps' words are there too.

## Round awards (Phase 9.9)
When a round ends, the results card shows the winner, then one card per award somebody earned, then the top 10.

| Award | For | Counted from |
|---|---|---|
| Safecracker | most vault locks cracked | `lock_opened` with its solver |
| Quick Draw | fastest correct SQL answer | `task_solved`: seconds from the question being issued to the correct submit (server clock) |
| SQL Brain | most SQL tasks solved | `task_solved` |
| Top Gun | most kills | `kill` (practice targets do not count) |
| Bounty Hunter | most bounty cash claimed | `bounty_claimed` |
| Big Haul | biggest single banking | `banked` |

- Ties go to whoever got there first. A player who left before the end is passed over, and an award nobody earned is not shown.
- `RoundAwards` (server) listens on the heist event bus; each award is one rule (Strategy). Tallies reset when the next round starts. Players joining during the intermission see the same card.
- The award names and units are in `shared/src/config/awards.ts`; the server sends only the award id, the winner and the number (`awards` on the `round` ended message).


## Classroom mode (Phase 14)
A teacher makes a **class** in the admin: a name, a six-character **join code**, which **banks are open**, a **city seed**, an optional **round length**, a **player cap** (60–200) and the **question set**: each question is released for a kind of task (vault locks, healing, guns, ammo). A class only ever receives questions released to it, for that kind of task.

**Joining.** A student signs in with Google, types the code in the menu (limited to 8 wrong guesses a minute) and is added to the class's roster. They wait in a lobby until the teacher presses **Start the match**; the match is a private room (its own thread and port) that plays the class's city. They connect with a ticket made for that class, so a ticket opens only that room. A locked class lets in only students already on its roster.

**Closed banks.** A bank the teacher did not open stays on the map marked CLOSED. Its vault cannot be worked, it has no loose cash, and the round does not wait for it.

**During a match** the teacher can end the round, start the next now, stop the room, remove or rename a student, lock the room to newcomers, and edit the class (the new question set and open banks apply at once, round length at the next round). When a round ends its standings and awards are saved and can be reviewed later.

## Teaching loop (Phase 16)
- **Hints climb a ladder:** a free one-line nudge, then the topic's concept card (free), then the question's own paid hints. Only paid steps lower the marks a question earns.
- **Errors in plain words:** a SQLite error comes with a tip on what it usually means.
- **While you fight:** the minimised pop-up keeps the question's tables in view; the editor autocompletes this question's tables and columns only.
- **After the round:** press V for the review: every question you met, your last query, the model answer and the concept cards. Nothing of it is sent during the round.
- **Fair difficulty:** a student whose profile is weak gets easier questions, more time and smaller heals (settings); the weakest topics come back now and then (spaced repetition).
- **Practice:** a solo drill from the menu, by topic and tier, with no match and no rewards; it counts toward the profile.
- **Pre/post tests:** a teacher sets a short fixed test before and after a unit; the gain per dimension shows on the class's Learning page.

## Before a class can play (Phase 21)
A class cannot start, and students cannot join it, until a teacher or administrator has ticked each statement of the school's terms in the class editor, including the plain statement that the game is violent (cartoon shooting and cars, no blood or gore). A new student is asked the year they were born once; only whether they are old enough is kept (the age is a setting, default 13), and someone found too young can only delete their account. Unused accounts, archived classes and old briefs are deleted on a schedule (Settings → Privacy). See `docs/privacy.md`.

## Planning the next heist (Phase 17.10)
When a round ends, a signed-in player sees **Plan the next heist** on the results card. It opens an open brief (`brief:plan`): the player writes a goal, when they are done and how they know it worked, and puts their queries in the editor (Run works as usual). It gives nothing in the game; a teacher marks it later against its rubric and the marks count as Build. The task stays open into the next round until its time runs out. `planningBriefs` (heist settings) turns it off; `taskKinds` (challenge settings) keeps briefs out of every in-round task and keeps planning to briefs only. By default it also leaves Python coding questions (`code`, Phase 52) out of open play; a class asks the ones its teacher releases.

## Dropping out and coming back (Phase 19.5)
A signed-in player who loses their connection mid-round keeps their seat: banked cash, kills, deaths and guns are held, and come back when they rejoin the same match in the same round, even after the join window has closed. What they were carrying is dropped as loot when they drop, as before. A seat lasts until the round ends. Signing in again from a second tab or device takes over: the older connection is closed ("Signed in somewhere else") and its seat passes to the new one. Players without an account have no seat, since nobody can prove it is them. The page comes back by itself after a drop: it says the connection is lost, waits for the server and counts down.


## Progression (Phase 26)
**XP and ranks (26.1).** A signed-in student earns XP two ways, both set in the admin (`progression`):
- **Learning:** a solved question pays by tier (20 / 35 / 55 / 80 / 120), ×1.25 when right first time with no paid hint, ×0.9 per paid hint, ×1.5 for a topic not solved recently. Part marks pay their share. The tutorial and the pre/post tests pay nothing.
- **Playing:** at the end of a round, 20 for finishing, 4 per kill, 8 per $1,000 banked, and 40 / 25 / 15 for the podium — **capped at 150 per round**, so a player who only fights cannot out-rank one who is learning (the cap is no more than three mid-tier first-try solves).
Ranks (Rookie → Mastermind by default) come from total XP. The HUD shows the rank, a bar to the next one, and "+N XP" when something is earned. XP only goes up and is deleted with the account.

**Skill tree (26.2).** Topics are grouped into nodes (Selecting → Filtering → Joins → Subqueries → CTEs → Window functions …). A node is *mastered* when the student has at least 3 counted questions on its topics and has earned 70 % of the marks available on them; it is *open* when everything it requires is mastered (the roots are always open). Press **J** to see it. The tree is an admin setting (`progression.skills`), so a teacher or admin can reshape it; the shipped questions' topics are all covered (a test enforces it). The tree currently shows progress and gates nothing in play — cosmetics (26.3) and the profile (26.9) use it.

**Cosmetics (26.3).** Outfits (shirt colour), masks and car paint are earned, never bought or won from a box: each is unlocked by reaching a rank or by mastering a skill-tree node (the free "Street grey" outfit aside). Open **Clothes** on the phone (**P**) to wear what you have earned; locked items show what they need. The server checks every choice, and everyone in the match sees how you look; your car wears your paint while you drive it (a tint over the car's colours). The catalog is an admin setting (`progression.cosmetics`). The wardrobe also asks **who you are**: six people, free for everybody, because who you are is a choice and not a reward. A saved catalog that names no people gets these six. On a server without a student database everyone is a guest: they choose among what is free, and it is forgotten when they leave.

**Streak bonus (26.4).** In a match, answers that are right at the first go, one after another, earn extra carried cash from the third on: $500 for the third, $1,000 for the fourth, and so on up to $3,000 (`heist.streak`). A wrong submit or a death ends the run, and each round starts everyone at zero. The cash is carried like any other, so it can be lost; the tutorial pays no streak.

**Daily contracts (26.5).** Each UTC day a student is dealt three short SQL contracts (for example "solve 3 Joins questions", "solve 2 questions of tier 3 or higher", "solve 5 right first time with no hints") from the admin-editable list in `progression.contracts`. The same student gets the same three all day; different students get different mixes. A finished question fills the contracts it counts for (never in the tutorial or a pre/post test) and finishing one pays XP. Finishing at least one contract on consecutive days builds a **day streak**: each extra day adds 10 % to contract XP, up to 7 days; a missed day starts again. Press **L** to see them.

**Weekly class league (26.6).** For each class and week (Monday to Sunday, UTC) every student who played or answered gets points: **10 per mark earned** on counted questions, **1 per $1,000 banked in class rounds (at most 100 points a week from cash)**, and 5 per round played. Learning therefore decides the table, and cash cannot win it alone. Teachers see the full table on the class page (with a week picker); students in the room see the top ten (**H**) with their learning and cash points apart. Ties share a rank. The weights live in `progression.league`.

**Seasons (26.7).** A season is a few weeks with a theme (`progression.seasons`: name, first and last day, a track). While one runs, every XP a student earns also fills the season's **free track**; each step unlocks a themed cosmetic (outfit, mask or car paint) that stays theirs after the season ends. There is nothing to buy and no paid track. The track and days left are shown in the wardrobe (**U**). Seasons may not overlap, and a season taken out of the settings can no longer be earned.

**Round card (26.8).** When a round ends, the review panel (**V**) offers a picture of the student's round — name, place, haul, kills, the awards they won and their best query with its time — that they can **save** or **share**. It is drawn on their own device; the game uploads nothing, and the model answer is never on it. An admin can switch cards off, or leave the query off (`progression.share`), for a class that should not trade answers.

## Squads (Phase 27)
A teacher can run a class in **squads of 3 or 4** (class setting: none, teacher's list, students pick, or balanced by mastery). A squad scores as one: its members' banked cash, kills, vault locks and solved tasks are added up and ranked on the scoreboard and at the end of the round, with four squad awards (Top Haul, Lock Breakers, Wolfpack, Brain Trust). Students who pick for themselves can do so until they have banked cash in the round, so cash cannot be carried from one squad to another. "Balanced by mastery" deals students out strongest-first in a snake so no squad is stacked, treating a student with no record yet as average.

**Roles.** Each member of a squad may take one role, each role once per squad (press **G**): *Hacker* (hints cost half), *Driver* (40 % less damage in a car), *Enforcer* (15 % less damage on foot), *Lookout* (rivals within 60 m show on their minimap). The perks are small and live in `heist.roles`; they have not been balanced in a real playtest yet.

**Squad HUD.** Squad-mates appear under the minimap with their health and what they are solving, and on the minimap and full map. No chat (out of scope).

## Game modes (Phase 28)
A class picks a **mode**; a mode is only settings (`modes` in the admin): which heist numbers it changes, how many banks are open, and whether the room plays a heist or duels. The teacher's own round length still wins over a mode's.
- **Classic heist** — the full game as before.
- **Smash and Grab** — five minutes, one bank (the lowest the class has open), two locks per vault, a short overtime.
- **SQL Quick Draw** — one against one. Students wait in a queue and are paired; after a short countdown both get *the same question* (from the class's released set, quick ones, no hints). The first correct answer wins the draw — a shot, counted as a kill — and the duel goes to whoever wins more than half of five draws. Nobody solving a draw in time scores for nobody; a student who leaves forfeits. There is no cash and no vault in this mode.

## Police and the wanted level (Phases 29.4 and 44)

**Crimes.** Cracking a lock, killing a player, a bank guard or an officer, and taking somebody's car earn stars (`heist.police.crimeStars`, up to `maxStars`). The bank's alarm and a fallen officer's radio report themselves. Everything else needs a **witness** (44.3): a guard or officer who can see you reports it at once; anybody else needs `callSeconds` to make the call, and a witness brought down before that never does. In the street there is always a passer-by; inside a block, in a building or on a roof only the people who can really see you count. Taking a car is a crime only in front of a guard or an officer.

**They arrive driving (44.1).** Each star is `perStar` officers, up to `officersPerCar` to a patrol car that appears out of sight 45–85 m away. An officer at the wheel sends the same commands as a player's client, so the car obeys the same physics; it keeps to the right, passes what stands in its way, pulls up near you and the officers get out. If you drive off they follow, and the one beside the driver shoots. Their cars can be taken.

**Getting away (44.2).** The police know only what they have seen. Out of sight, they search a circle round where they last saw you (`searchRadius`, wider with each star), drawn on both maps, and the stars go dim. Outside it, every `escapeSeconds` takes a star; hiding inside works too but takes four times as long (`hidingShare`). At none they go home. Dying, leaving or a new round also clears the record.

**Arrest (44.4).** Below `shootFromStars` (two) officers never shoot. Standing still, or lying on the road, within reach of one for `arrestSeconds` is an arrest: the police keep your guns and `arrestCashShare` of the cash you carry, an open question is over, and you start again at the hospital. Walking off breaks it. It is milder than dying, where all of the cash is dropped.

**The top levels (44.5).** From `roadblockFromStars` officers block the street ahead; from `spikesFromStars` a strip of spikes lies before them: a car that drives over it goes on with flat tyres, at half the speed and grip. It leaves room at the kerb. From `helicopterFromStars` a helicopter searches with a light (two over the city at most): a roof hides you from it, and a car outruns it. From `swatFromStars` (four) the officers sent out are announced in SWAT gear: you can see how hot it is. It is their looks only; health, speed and guns are the same.

Tutorial and duel rooms have no police. All numbers are settings.

## The phone (Phase 45)

**P** takes out your phone. Every screen that is not needed in a fight is an app on it: Hack (the question list, also on Tab), Map (also M), Jobs, Contacts (your squad), Shop (prices; buying still needs a counter), Messages (the story), Skills, Clothes, Me, City DB, Records, League, Chips, Replay and Settings. The arrows and Enter work it, so you keep walking and looking round. A screen can still be given a key in Settings → Controls.

**Seen by all.** Whoever has the phone's question open holds it in both hands (`Flag.Phone`, set by the server). They are a good target, and you are when you do. While the question panel is open the picture slides over, so the street stays centred in what is left of the window.

**Right answers show (45.3).** A cracked vault lock cuts the power: lamps, windows and the bank go dark within 52 m for 5 s, 11 s for the last lock, which also blows sparks and dust out of the door. Guns and ammo are dropped by a drone, healing glows green. It is a show only: the server gives the reward the moment the answer is right.

**Tips (45.4).** One short line at a time, when it applies (hurt, driving, armed, carrying cash, wanted), at most twice each and never after you have done it.

## The street (Phase 43)

About 700 passers-by are in the city (`atmosphere.crowd`): they walk, talk, sit, wait for the bus and cross with the lights. They run from shots and explosions, jump out of the way of cars, and go down to a bumper, a bullet or a fist; they always get up and run. Nobody dies. Each client makes its own crowd, so they are no part of the match: nothing about them is sent, and they cannot be used to hide from or win against anybody. You can see the driver of every moving car, and taking one throws its driver onto the road. Lamps, trees, benches, stalls, awnings and signs differ by district. A car sends them flying; they are for the eye only, so they never stop a car or a bullet.

## Weather (Phase 29.5)

The match clock is cut into spells of `atmosphere.weather.spellMinutes`, each clear, foggy, rainy or stormy by `weights`, the same for everyone and blended over `blendSeconds`. Fog shortens how far you see; rain wets the streets and adds a rain sound, and a storm brings lightning and thunder at the same moment for everyone. It changes nothing about shooting, damage or grading.

## Shops (Phase 29.6)

A counter stands beside every safehouse. Press F to open it and spend the cash you are carrying (not banked cash) on body armour, which soaks damage before health until it runs out or you die, or on a full reload of the gun you hold. Prices and amounts are in `heist.shop`. Spending carried cash lowers what you could have banked, so buying is a risk against score.

## Car radio (Phase 29.7)

At the wheel, R steps the radio through three stations and off. The tunes are made by the sound synth, so they cost no download. It follows the ambience volume in Settings.

## Districts (Phase 30.1)

The city is five districts, each with its own building style, a landmark tower you can see across the rooftops, and a colour on the full map (M): Financial District (glass towers), Old Town (brick), The Docks, Market Row, Campus Heights.

## Hidden caches (Phase 30.2)

Each round, cash is stashed in open spots around the city (settings `heist.caches`). You only see one when you are close: a bag under a golden beam, and a `?` on the minimap. Walk over it to take the cash. They are somewhere new every round.

## Data chips (Phase 30.3)

Glowing blue cards lie in fixed places around the city. Walk over one for a little cash and a piece of SQL trivia; Y shows the ones you have found. A signed-in student keeps their finds from match to match.

## Safehouse upgrades (Phase 30.4)

At a shop counter you can spend banked cash on lasting upgrades: faster banking, armour when you spawn, keeping part of your cash when you die, and seeing hidden caches and chips from further away. They stay with your account. The price comes off the cash you banked this round, so each one is a bet on the future.

## Exploring (Phase 30.5)

The full map (M) starts covered in fog except for the district you spawned in. Walk into a district to uncover it and learn its name and landmark. Signed-in students keep what they have uncovered.

## Side jobs (Phase 30.6)

Every district has a job board (a purple marker). Press F: some give a **delivery** (run a parcel to another district) and some a **street race** (a lap through junction checkpoints, in a car). Reach the end in time, then answer a SQL question to be paid. Dying or running out of time fails the job.

## Stealth or loud (Phase 30.7)

Press X to move quietly: you are 25% slower, but a vault lock cracked while no guard or officer can see you sets off no alarm and brings no police. Crack every lock of a vault that way and its cash is 30% bigger. Go loud (the default) and the alarm rings and the guards come, but each lock pays you $500 on the spot.

## A heist in three acts (Phase 31.1)

1. **Setup.** Use the intel terminal on the pavement outside a bank and answer a question. Each correct answer is an intel point (up to 3): the first shows the bank's guards on your map, the second makes the alarm die down faster, the third adds 10% to the vault's cash.
2. **The heist.** Crack the vault's locks.
3. **The getaway.** Pick up the cash and get it to a safehouse before anyone stops you. Banking it completes the heist.

## Contracts (Phase 31.2)

Each district's board offers a choice of contracts: a delivery, a street race, recon of other banks, sabotage, data theft or an escort. All end with a SQL question; answer it correctly to be paid. Sabotage blinds a bank's guards for a minute; data theft pays most but brings the police; an escort fails if the person you are walking dies.

## The getaway and intel (Phase 31.3)

Once you carry the vault's cash, the police guess you will run for the nearest safehouse, and set their roadblock on that way. The intel you gathered outside the bank pays off here: with some, you are shown the roadblock on your minimap; with full intel it is held by one officer, not two.

## The payout (Phase 31.4)

When you bank a vault's cash, a payout screen shows what it was made of (vault cash, ghost and intel bonuses, loud-lock bonuses), what you banked, and the mastery XP you earned (more for a higher bank and for a ghost job). If you die on the getaway, it shows the take you lost.

## The opening (Phase 46.1)

Somebody new does not start at a spawn point but in the middle of a getaway: at the wheel of a sports car already doing 12 m/s, with $1,500, one star and the nearest safehouse marked. The client asks for it once, at the first click or key; the server grants it when the player has nothing yet, the street ahead is clear and fewer than five others are doing the same (`heist.opening`). Story scenes wait until it is over.

## A heist as a crew (Phase 46.3)

From the first lock on, each member of a squad is told their part in one line, by role: the hacker opens, the enforcer holds the room, the lookout watches the street, the driver waits at the marked door. It is advice: anybody may do anything. If a squad-mate drives whoever carries the take, and it is banked within 90 s of the ride, the driver gets 15 % of it on top (`heist.crew`).

## Big moments (Phase 46.2)

A wide card, one at a time, for the few things worth it: the getaway, the cash coming out of the vault, the score banked, the police lost from two stars or more, an arrest, a driver's cut, a landed jump. While you are down the street goes grey.

## Round the city (Phase 47)

Every street runs on past the last block to a four-lane highway ring. South of it lie a promenade, a beach with a pier, and the sea; on the other sides hills rise to about 14 m, with a fence at the edge of the world. Cars and people climb them; a car that leaves the ground flies, and leans as it lands. `city.outskirts` sets how far the world goes on (134 m by default; 0 gives the old walled city, and a map can ask for it as `city~outskirts=0`).

Traffic lights stand at every junction inside the ring and show what the self-driving cars obey; they wait behind the stop line, so the crossing stays free. Traffic drives the highway at 15 m/s without stopping; whoever comes from a street waits for a gap. Cars that nobody is near join the road again in the haze where players are, so a few dozen keep every street busy. Police cars come from the highway too.

**Jumps (47.3):** eight wooden ramps stand about, marked on both maps. Landing one at the wheel, straight and in one piece, at least 8 m on, pays $400 once a round per ramp, and $2,500 more for the last of the eight (`heist.stunts`). At full speed a sedan flies about 35 m.

## The story (Phase 32.2)

Each bank has a fixer and a chain of three steps: gather intel on the bank, finish the kind of contract the fixer asks for, then crack the vault and bank the take. Finishing a chain pays cash and XP and gives a page of evidence, and opens the next bank's chain. Press I for the journal. You can do a chain alone; squad-mates close by when you finish a heist share its credit.

## Scenes, barks and the crew's line (Phases 32.3 and 32.4)

When a story chain opens or ends, a short scene plays in the fixer's voice (Enter for the next line, Escape or Skip to end it). During a heist the fixer says a line at key moments: intel gained, a lock cracked, the vault open, the getaway, the heist done or lost, the police closing in, a contract done. Questions that belong to the story carry one line from the crew above the task. All the words are in admin → Settings → Story.

## The city is a database (Phase 33)

Press T for the city database terminal. The guards, cameras, cash lying about, wanted players, police, banks and vault doors are tables, live. Pick a request ("show every guard", "the guards of Metro Capital", "who the police are chasing"), read its tables and write the SQL: a right answer puts those places on your minimap for a while, and a harder question keeps them there longer. From the higher tiers a right `UPDATE` switches a bank's cameras off (its guards go blind for a minute) or has a vault door open its next lock. It only shows what is near you, you must wait between tries, and a wrong query shows nothing.

## Cops and robbers (Phase 34.1)

In this mode (the teacher picks it), every fourth student is a cop. Cops carry a pistol and armour, cannot rob, and score for each robber they put down and for cash they recover. The game logs where each robber has been every few seconds, and only cops can read the log: press T and answer a request such as "where were the robbers carrying $20,000 or more in the last 30 seconds?" and the places show on the cops' map. Robbers should keep moving, and keep their cash close.

## Three-part queries for a squad (Phase 34.2)

In the city database terminal, a squad can take the co-op request: one query in three parts, one part for each of you (the body of two CTEs and the SELECT that joins them). Everyone writes their own part. When all three are right, they are put together and checked as one query; if it holds, the next lock of that bank's vault opens and each of you is paid.

## The inside man (Phase 34.3)

Crack a lock and your man on the inside may ring: his query is broken, and the guards are watching. A "fix this query" question opens at once. Fix it in time for a tip and for the guards at that bank to stand down; ignore it and he hangs up.

## Leanest-query leaderboards (Phase 34.4)

Solve a write question and the game prices your query: about how many rows it reads (using a key beats reading a whole table) and how long it is. You get your place in your class and in the game right away, and Z shows the top of each table. A shorter, leaner query for the same answer climbs the table, so there is always a reason to go back and tighten one up.

## A teacher's own heist (Phase 34.5)

In the admin, **My heists** lets a teacher write a story and choose a chain of questions for one bank. Each lock asks the next question, the same for the whole class. Take it as the class's game mode to play it, and hand its share code to another teacher to let them copy it.

## Ghost heists (Phase 34.6)

The fastest heist on each bank is kept as a ghost. The moment you begin on that bank, a pale figure sets off from the start and replays that run beside you, and shows on your minimap. Finish faster and it is your ghost the next student races. A run that ends in death does not count.

## Country looks (Phase 34.7)

Under Settings → Language, pick a **Country look**: India or the United Kingdom change the money symbol and digit grouping, the banks' names and the crew's names, everywhere the game writes them. The numbers underneath do not change, so a class can mix looks and still play the same heist.

## Photo mode (Phase 64.5)
Press L (or Camera on the phone) to hide the screen and move the camera yourself: up to 4 m from your head, never through a wall. Pick one of six looks, blur the background, and click to save the picture to your downloads. The world does not wait: you stand still meanwhile, and if you are hit the camera goes away.

## Kill-cam (Phase 35.1)

When another player puts you down, the camera moves to where they stood and looks back at you for 3.5 s, with a line saying who it was and how long their last answer took. It teaches that a fast query was what made them dangerous. Guards, dummies and your own falls do not trigger it.
