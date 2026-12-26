import { DefaultLoadingManager, PerspectiveCamera, Scene, Vector3 } from 'three';
import {
  keyLabel,
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_COMBAT_SETTINGS,
  DEFAULT_MOVEMENT_SETTINGS,
  hourAt,
  weatherAt,
  DEFAULT_ATMOSPHERE_SETTINGS,
  SIM_DT,
  TEST_MAP,
  BANK_LAYOUTS,
  mapById,
  nearestAnchor,
  WEAPON_IDS,
  Flag,
  aimOrigin,
  raycastMap,
  type ProfileMessage,
  type SelfState,
  type WantedView,
  weaponFromWire,
  TUTORIAL_STEPS,
  placeAt,
  type KillEvent,
} from '@heist/shared';
import { GameAudio, type HeardCar } from './audio/GameAudio';
import { CityAcoustics } from './audio/acoustics';
import { GestureAudio } from './audio/GestureAudio';
import { CaptionedAudio } from './audio/CaptionedAudio';
import { CaptionView } from './ui/hud/CaptionView';
import { RankView } from './ui/hud/RankView';
import { SkillTreeView } from './ui/profile/SkillTreeView';
import { WardrobeView } from './ui/profile/WardrobeView';
import { ContractsView } from './ui/profile/ContractsView';
import { LeagueView } from './ui/profile/LeagueView';
import { ShareCardView } from './ui/share/ShareCardView';
import { SquadView } from './ui/hud/SquadView';
import { CollectionView } from './ui/hud/CollectionView';
import { PoliceScene } from './police/PoliceScene';
import { SkyWay } from './police/SkyWay';
import { ActsView } from './ui/hud/ActsView';
import { StoryView } from './ui/hud/StoryView';
import { GhostRenderer } from './heist/GhostRenderer';
import { LeaderboardView } from './ui/hud/LeaderboardView';
import { ChordWatcher } from './input/ChordWatcher';
import { CheatPrompt } from './ui/hud/CheatPrompt';
import { KillCamView } from './heist/KillCamView';
import { TeamBadge } from './ui/hud/TeamBadge';
import { CityDbView } from './ui/hud/CityDbView';
import { BarkView, SceneView } from './ui/hud/SceneView';
import { PayoutView } from './ui/hud/PayoutView';
import { BoardView } from './ui/hud/BoardView';
import { ApproachBadge } from './ui/hud/ApproachBadge';
import { JobView } from './ui/hud/JobView';
import { ShopView } from './ui/hud/ShopView';
import { DuelView } from './ui/hud/DuelView';
import { StreetLife } from './world/crowd/StreetLife';
import { bakeMeanwhile, bakePedestrian } from './world/crowd/bakePedestrian';
import { foeMarkers, mateMarkers } from './ui/minimap/minimapModel';
import type { ProgressMessage, ReviewMessage, RoundMessage } from '@heist/shared';
import type { LookView, Person } from '@heist/shared';
import { SettingsPanel } from './ui/settings/SettingsPanel';
import { startSettings } from './settings/bootstrap';
import { LoadingView } from './ui/loading/LoadingView';
import { Coach } from './ui/hud/Coach';
import { PhoneView } from './ui/phone/PhoneView';
import { theme } from './theme/theme';
import { Screens } from './ui/screens';
import { CrewPlan } from './ui/moments/CrewPlan';
import { Moments } from './ui/moments/Moments';
import { OpeningRun } from './ui/moments/OpeningRun';
import { bindingsFrom } from './input/Bindings';
import { GamepadAdapter } from './input/GamepadAdapter';
import { AimAssist, type AimTarget } from './input/AimAssist';
import { Gunfire, forceOf } from './render/Gunfire';
import { Impacts } from './render/action/Impacts';
import { JoinPause } from './render/JoinPause';
import { PictureQueue } from './render/PictureQueue';
import { WeaponHand } from './game/WeaponHand';
import { WeaponWheel } from './ui/hud/WeaponWheel';
import { TouchControls } from './ui/touch/TouchControls';
import { prepareSounds } from './audio/synth';
import { CharacterModel, PALETTES } from './entities/CharacterModel';
import { FallenBodies } from './entities/FallenBodies';
import { Blows } from './entities/ragdoll/Blows';
import { MapObstacles } from './entities/ragdoll/MapObstacles';
import { RemotePlayers } from './entities/RemotePlayers';
import { sharpen } from './entities/sharpen';
import {
  inUniform,
  loadCharacters,
  FIRST_STRANGERS,
  loadFiner,
  loadLaw,
  loadStranger,
  STREET,
  type LawBodies,
  gltfCharacterFactory,
  portraitOf,
} from './entities/characterAssets';
import type { CharacterFactory, CharacterRig, GunPlace } from './entities/CharacterRig';
import { dressRehearsal } from './entities/dressRehearsal';
import { BackgroundLoads } from './net/BackgroundLoads';
import { SnapshotClock } from './net/SnapshotClock';
import { thresholdsFor } from './entities/animation';
import { FixedStepLoop } from './game/FixedStepLoop';
import { OwnBody } from './game/OwnBody';
import { LocalPlayer } from './game/LocalPlayer';
import { PredictedPlayer } from './game/PredictedPlayer';
import { GameClient } from './net/GameClient';
import { DelayedTransport, WebSocketGameTransport, type GameTransport } from './net/GameTransport';
import { InputBatcher } from './net/InputBatcher';
import { HttpAccountApi } from './net/account';
import { serverAddressFor } from './net/serverAddress';
import { classRoomUrl, roomStatus } from './net/classRoom';
import { h } from './ui/dom';
import { ReviewView } from './ui/profile/ReviewView';
import { ProfileView } from './ui/profile/ProfileView';
import { LiveWorld } from './net/liveWorld';
import { setRewardIcons } from './ui/icons/icons';
import { chooseGameUrl, tutorialUrl } from './net/lobby';
import { buildTaskOptions } from './heist/taskOptions';
import { Hotkeys, isTyping } from './input/Hotkeys';
import { InputSampler } from './input/InputSampler';
import { PointerLock } from './input/PointerLock';
import { CombatFeedback } from './game/CombatFeedback';
import { RoundUi } from './heist/RoundUi';
import { ScoreboardView } from './ui/hud/ScoreboardView';
import { BankingProgress } from './heist/BankingProgress';
import { CacheBeacons } from './heist/CacheBeacons';
import { LootRenderer } from './heist/LootRenderer';
import { HeistWorld } from './heist/HeistWorld';
import { createGun, loadGuns, nextFlash } from './entities/GunModel';
import { Interactions } from './heist/Interactions';
import { HitboxDebug } from './entities/HitboxDebug';
import { Tracers } from './render/Tracers';
import { Hud } from './ui/hud/Hud';
import { CameraRig } from './render/CameraRig';
import { CameraFeel } from './render/CameraFeel';
import { DownView } from './render/DownView';
import { reducedMotion } from './settings/accessibility';
import { FrameStats } from './render/FrameStats';
import { AimView } from './render/AimView';
import { WeaponTable } from './game/WeaponTable';
import {
  hospitalMarker,
  type Marker,
  markersFor,
  objectiveMarker,
  VaultAlerts,
} from './ui/minimap/minimapModel';
import { FullMapView } from './ui/minimap/FullMapView';
import { TutorialBeacon } from './tutorial/TutorialBeacon';
import {
  realMatchSearch,
  TutorialGuide,
  tutorialInvite,
  tutorialTarget,
} from './tutorial/TutorialGuide';
import { feedText } from './heist/feedText';
import { MinimapView } from './ui/minimap/MinimapView';
import { loadCarAssets } from './vehicles/carAssets';
import { CarEffects } from './vehicles/CarEffects';
import { CHASE_RIG, ChaseCamera } from './vehicles/ChaseCamera';
import { OwnCar } from './vehicles/OwnCar';
import { RemoteVehicles, type RiderPose } from './vehicles/RemoteVehicles';
import { StreetEffects } from './render/StreetEffects';
import { blow } from './render/wind';
import { VehicleControls } from './vehicles/VehicleControls';
import { createRenderer, graphicsDone, nextFrame } from './render/createRenderer';
import { PhotoMode } from './photo/PhotoMode';
import { PostFx } from './render/PostFx';
import {
  FIRST_SHARPNESS,
  pixelPlan,
  PLAIN_SHARPNESS,
  QUALITY_PRESETS,
  SHARPNESS,
  SharpnessControl,
} from './render/quality';
import { addLighting } from './render/lighting';
import { GridLighting, LightGrid } from './render/LightGrid';
import { lightRoomNear, ringAlarm } from './render/rooms';
import { standStill } from './render/standStill';
import { WarmUp } from './render/WarmUp';
import { WeatherFx, pinnedWeather } from './render/WeatherFx';
import { recoverFromChipLoss } from './render/chipLost';
import { answers, isBroken, Rejoin } from './net/Rejoin';
import { PlayPrompt } from './ui/hud/PlayPrompt';
import { judgeComputer, readComputer } from './render/computerCheck';
import { computeViewport } from './render/viewport';
import { CarDebris } from './vehicles/CarDebris';
import { CarTarget } from './vehicles/CarTarget';
import { CarLights } from './vehicles/CarLights';
import { Clouds, coverIn } from './render/sky/Clouds';
import { AirGlow } from './render/AirGlow';
import { applyCameraSpot, spotCars } from './render/cameraSpots';
import { sceneBudget } from './render/sceneBudget';
import { timeFrames } from './render/timeFrames';
import { ChannelChallengeApi } from './net/ChannelChallengeApi';
import { SqlPanel } from './ui/sql/SqlPanel';
import { StorageDraftStore } from './ui/sql/DraftStore';
import { SqlPanelController } from './ui/sql/SqlPanelController';
import { rewardLabel } from './ui/sql/labels';
import './ui/sql/sqlPanel.css';
import {
  buildMapObject,
  hideFurnitureBoxes,
  hideKitCovered,
  setClosedDoors,
} from './world/MapRenderer';
import { buildBankFurnishings, buildBankFurniture } from './world/bank/BankFurnitureArt';
import { buildBankFacades } from './world/bank/BankFacadeArt';
import { buildBankDecor } from './world/bank/BankDecorArt';
import { BankLod } from './world/bank/BankLod';
import { buildBankFixtures } from './world/bank/BankFixturesArt';
import { buildBankShells, insideDressedBank } from './world/bank/BankShellArt';
import { BankPictures, createBankMaterials } from './world/bank/bankMaterials';
import { VaultArt } from './world/bank/VaultArt';
import { loadFurnishings } from './world/bank/furniture/furnishings';
import { loadCity, type LoadedCity } from './world/city/loadCity';
import { skyAt } from './render/dayNight';
import { Outskirts } from './world/outskirts/Outskirts';
import { createCityArt, type CityStreamer } from './world/city/CityRenderer';
import { StreetAir } from './world/street/air/StreetAir';
import { HackScene } from './hacks/HackScene';
import { ViewAside } from './render/ViewAside';
import { followServerMap } from './world/followServerMap';
import { PlaceCard, PlaceWatch } from './ui/hud/PlaceCard';
import { MissionTitle, MissionWatch } from './ui/hud/MissionTitle';
import { BustedView } from './ui/hud/BustedView';

// Composition root for the client.
// ?map=heist|city|city:<seed> picks the map; on joining, the page follows whatever map the server plays.
const params = new URLSearchParams(location.search);
// ?view=<name> stands at one of the spots the look of the game is judged by, with nobody else there.
const spot = applyCameraSpot(params);
document.body.classList.toggle('view-only', spot !== undefined);
const server = serverAddressFor(location, params);
// The player's own settings (keys, look, sound, picture, access, language), live from here on.
const account = new HttpAccountApi(server.account());
const { store: settings, i18n } = startSettings(account);
const loading = new LoadingView(i18n);
document.body.appendChild(loading.root);
DefaultLoadingManager.onProgress = (_url, arrived, asked) => loading.files(arrived, asked);
const bindings = bindingsFrom(() => settings.current);
// ?tutorial plays the tutorial: a private room on the tutorial map, with a guide.
const tutorial = params.has('tutorial');
const weatherPin = params.get('weather');
/** Holds the weather's clock still, to look at one moment of a storm. */
const momentPin = params.get('moment');
// Without ?map the page builds the default city (the server's default too, so no reload).
// ?class=<id> plays the city of that class's room, whatever the page was opened with.
const classId = Number(params.get('class') ?? 0) || undefined;
const classRoom = classId ? await roomStatus(server, classId) : undefined;
if (classId && classRoom?.state !== 'live') {
  // The room closed (or never opened): back to the menu.
  location.search = '';
  await new Promise(() => {});
}
const classMap = classRoom?.state === 'live' ? classRoom.mapId : undefined;
const MAP = mapById(tutorial ? 'tutorial' : (classMap ?? params.get('map') ?? 'city')) ?? TEST_MAP;
/** Remote players are drawn this far in the past (smooth interpolation); shots are rewound by it too. */
const INTERP_DELAY_MS = 100;
// ?fx=off draws without the effects; ?sharp=<pixels per CSS pixel> pins the sharpness.
const { renderer, effects, shaders } = await createRenderer({
  plain: params.get('fx') === 'off',
});
// Without a graphics chip there is not a frame a second to spare for shadows.
renderer.shadowMap.enabled = judgeComputer(readComputer()) !== 'no-graphics';
renderer.domElement.classList.add('game-view');
recoverFromChipLoss(renderer, () => {
  const text = i18n.t('picture.lost');
  document.body.append(h('p', { class: 'picture-lost', text, attrs: { role: 'alert' } }));
});
document.body.appendChild(renderer.domElement);

const scene = new Scene();
// The scene is drawn several times a frame, shadows included, but things move only once.
scene.matrixAutoUpdate = scene.matrixWorldAutoUpdate = false;
const lighting = addLighting(scene);
/** Re-light the scene when the hour has moved this much (~10 s of a 30-minute day). */
const SKY_STEP_HOURS = 0.005;
/** A crash that takes this much speed (m/s) off your car shakes the view as hard as it gets. */
const CRASH_JOLT = 22;
/** An explosion is felt this far away (m). */
const BLAST_FELT = 45;
/** How quickly the chase camera turns after the car (1/s), and how far it looks down (rad). */
const hourParam = params.get('hour');
const fixedHour = hourParam !== null && hourParam !== '' ? Number(hourParam) : undefined;
// Banks are dressed (floors, walls, ceilings, stone) instead of drawn as plain boxes.
const bankPictures = new BankPictures();
const bankMaterials = MAP.banks?.length ? createBankMaterials(bankPictures) : undefined;
const mapObject = buildMapObject(MAP, bankMaterials ? insideDressedBank(MAP) : undefined);
scene.add(mapObject);
// Interiors are drawn only near a bank, and only the storeys that can be seen (BankLod).
const bankLod = new BankLod(MAP.banks ?? [], BANK_LAYOUTS);
if (bankMaterials) {
  const shells = standStill(buildBankShells(MAP, bankMaterials));
  scene.add(shells);
  bankLod.add(shells);
  const fixtures = standStill(buildBankFixtures(MAP, bankMaterials));
  scene.add(fixtures);
  bankLod.add(fixtures);
}
if (bankMaterials) {
  const decor = standStill(buildBankDecor(MAP, bankMaterials));
  scene.add(decor);
  bankLod.add(decor);
}
const facades = bankMaterials ? buildBankFacades(MAP, bankMaterials) : undefined;
if (facades) scene.add(standStill(facades.root));
// Round vault doors that turn, unbolt and swing open as locks are cracked; keypads and alarms.
const vaultArt = bankMaterials ? new VaultArt(MAP, bankMaterials) : undefined;
if (vaultArt) {
  scene.add(vaultArt.root);
  bankLod.add(vaultArt.root);
}
// ?vaultdemo cracks every vault's three locks offline, 3 s apart, to watch the door (no server needed).
if (vaultArt && params.has('vaultdemo')) {
  const views = (opened: number) =>
    (MAP.vaults ?? []).map((v) => ({ id: v.id, tier: v.tier, locks: 3, opened }));
  for (const opened of [0, 1, 2, 3])
    setTimeout(
      () => {
        const now = performance.now() / 1000;
        vaultAlerts.observe(views(opened), now);
        vaultArt.onVaults(views(opened), now);
      },
      4000 + opened * 3000,
    );
}
const world = new HeistWorld(MAP);
const loot = new LootRenderer(scene);
const cacheBeacons = new CacheBeacons(scene);
const chipBeacons = new CacheBeacons(scene, 'chip');

/** Field of view (deg) when not aiming; aiming narrows it by the gun's zoom. */
const BASE_FOV = settings.current.look.fov;
const camera = new PerspectiveCamera(BASE_FOV, 1, 0.1, 2500);
// With a question open the street is centred in what is left of the window (45.2).
const viewAside = new ViewAside(camera, document.documentElement);
const aimView = new AimView(BASE_FOV);
const postFx = new PostFx(renderer, scene, camera, effects, lighting.shadows);
/** Without a graphics chip every drawing counts: there shaders are made when they are needed. */
const warmUp = effects ? new WarmUp(scene) : undefined;
/** Lamps, headlights and signs that really light the street. */
const lightGrid = effects ? new LightGrid() : undefined;
if (lightGrid) renderer.lighting = new GridLighting(lightGrid);
const weatherFx = new WeatherFx(scene, lighting, DEFAULT_ATMOSPHERE_SETTINGS.weather, {
  lights: lightGrid,
  below: effects
    ? (x, y, z) => {
        const down = raycastMap(MAP, x, y, z, 0, -1, 0, 60);
        return down === undefined ? undefined : y - down;
      }
    : undefined,
  thunder: (volume, near) => audio.thunder(volume, near),
  calm: () => reducedMotion(settings.current),
});
const clouds = effects ? new Clouds(() => shaders?.passes ?? 0) : undefined;
const airGlow = lightGrid ? new AirGlow(lightGrid) : undefined;
if (airGlow) scene.add(airGlow.mesh);
/** Browser storage, when the browser allows it (private windows may not). */
const storage = (() => {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
})();
/** Fewer pixels while frames run long, more when they do not. */
const sharpness = new SharpnessControl(effects ? SHARPNESS : PLAIN_SHARPNESS, storage);
/** The player's fixed picture quality; none means automatic. */
let pinnedSharpness: number | undefined;
const sharpParam = spot ? (params.get('sharp') ?? FIRST_SHARPNESS) : params.get('sharp');
/** While a photo is taken every pixel of the screen is drawn. */
let sharpestNow = false;
const resize = (): void => {
  const v = computeViewport(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  const wanted = sharpestNow
    ? window.devicePixelRatio
    : sharpParam
      ? Number(sharpParam)
      : (pinnedSharpness ?? sharpness.sharpness);
  // Without the effects there is no upscaler: the browser stretches a smaller picture instead.
  const plan = pixelPlan(wanted, window.devicePixelRatio);
  renderer.setPixelRatio(effects ? plan.output : Math.min(v.pixelRatio, wanted));
  renderer.setSize(v.width, v.height);
  postFx.setScale(plan.scale);
  camera.aspect = v.aspect;
  camera.updateProjectionMatrix();
};
// Several passes a frame; count them all in the overlay.
renderer.info.autoReset = false;
resize();
window.addEventListener('resize', resize);

const spawn = MAP.spawns[0] ?? { x: 0, z: 0, yaw: 0 };
const player = new LocalPlayer(MAP, DEFAULT_MOVEMENT_SETTINGS, spawn);
// A generated city is drawn once its surfaces arrive (near blocks in detail, the rest as
// stand-ins); until then, or if they fail to load, as boxes.
/** Houses lower than this are never in a helicopter's way (m): the lowest a school's match flies one. */
const HELICOPTERS_FROM = 24;
/** The city may be here before the police are, or after: they ask. */
let skyWay = new SkyWay();
let cityArt: CityStreamer | undefined;
let streetAir: StreetAir | undefined;
let cityParts: LoadedCity | undefined;
/** The loading screen stays until the houses are there, or are known not to come. */
let cityOnItsWay = MAP.city !== undefined;
const city = MAP.city;
/** The country round the city: hills, the highway, the sea (Phase 47). */
const outskirts = city?.outskirts && new Outskirts(city, city.outskirts, effects);
if (outskirts) {
  outskirts.setNight(lighting.state.night, lighting.state.hour);
  scene.add(outskirts.root);
}
if (city)
  loadCity()
    .then((parts) => {
      cityParts = parts;
      outskirts?.dress(parts.surfaces, parts.skins);
      cityArt = createCityArt(parts, city, BANK_LAYOUTS);
      skyWay = new SkyWay(cityArt.tallBlocks(HELICOPTERS_FROM));
      cityArt.prime(player.body.x, player.body.z);
      scene.add(cityArt.root);
      streetAir = new StreetAir(city, cityArt.paint, effects ? lightGrid : undefined);
      scene.add(streetAir.root);
      hideKitCovered(mapObject);
      parts.setNight(lighting.state.night, lighting.state.hour);
    })
    .catch((error: unknown) => console.warn('city kit unavailable, drawing boxes', error))
    .finally(() => (cityOnItsWay = false));
/** Everything the game can start without; downloads begin once you are in the match. */
const later = new BackgroundLoads();
if (bankMaterials) {
  later.add('bank pictures', () => bankPictures.load());
  // Made here from what is there already: during a match it would hold up the game.
  const built = standStill(buildBankFurniture(bankMaterials, MAP));
  scene.add(built);
  bankLod.add(built);
  hideFurnitureBoxes(mapObject);
  later.add('bank furniture', async () => {
    const scanned = standStill(buildBankFurnishings(await loadFurnishings(), MAP));
    scene.add(scanned);
    bankLod.add(scanned);
  });
}
const predicted = new PredictedPlayer(player);
const input = new InputSampler(window, undefined, bindings);
input.setLook(spawn.yaw);
// ?at=x,z[,y[,yaw]] starts the player there, to look at a place (offline: a server puts you back).
const atParam = params.get('at')?.split(',').map(Number);
if (atParam && atParam.length >= 2 && atParam.every(Number.isFinite)) {
  const [x = 0, z = 0, y = 0, yaw] = atParam;
  player.teleport(x, y, z);
  if (yaw !== undefined) input.setLook(yaw);
}
// Newcomers in a real match are pointed at the tutorial until they have finished it once.
const invite = tutorial ? undefined : tutorialInvite(document.body, storage);
const playPrompt = new PlayPrompt(document.body, i18n, invite);
const pointer = new PointerLock(renderer.domElement, input, (locked) => {
  playPrompt.setLocked(locked);
});
// The browser asks before it closes the tab on Ctrl+W, which no page can refuse outright.
window.addEventListener('beforeunload', (event) => {
  if (input.closingByMistake) event.preventDefault();
});
const rig = new CameraRig(camera, MAP);
// Behind and above a car, centred (no shoulder), pulled in by walls like the on-foot camera.
const carRig = new CameraRig(camera, MAP, CHASE_RIG);
const chase = new ChaseCamera(carRig, input);

// Network: ?server=<port> (default 8080) or a full address, ?name=, ?lag=<one-way ms> to simulate latency.
const lag = Number(params.get('lag') ?? 0);
// The lobby says which match (and which port, when matches run in their own threads) to join.
// ?class=<id>: the room a teacher started for that class (the lobby says where it runs).
const gameUrl = tutorial
  ? tutorialUrl(server)
  : classRoom?.state === 'live'
    ? classRoomUrl(server, classRoom.port)
    : await chooseGameUrl(server);
const thresholds = thresholdsFor(
  DEFAULT_MOVEMENT_SETTINGS.walkSpeed,
  DEFAULT_MOVEMENT_SETTINGS.sprintSpeed,
);
// Real people if the character files load; the placeholder boxes otherwise (offline, blocked asset, old browser).
// ?people=plain: the plain figures the game had before, a smaller download.
const players = await loadCharacters(params.get('people') === 'plain');
/** Guards and officers in uniform, once downloaded. */
let law: LawBodies | undefined;
const buildRig: CharacterFactory = players
  ? inUniform(gltfCharacterFactory(players, thresholds), () => law, players.clips, thresholds)
  : (seed) =>
      new CharacterModel(
        PALETTES[Math.abs(seed) % PALETTES.length] ?? {
          shirt: 0xd4a017,
          trousers: 0x222222,
          skin: 0xe0b48a,
        },
        thresholds,
      );
/** The boxes of the city, as falling bodies and feet meet them. */
const underfoot = new MapObstacles(() => MAP);
const createRig: CharacterFactory = (seed, wish) => {
  const rig = buildRig(seed, wish);
  rig.standOn?.(underfoot);
  return rig;
};
const remotes = new RemotePlayers(scene, createRig);
// Cars: the server owns them; this draws them, and predicts the one you drive.
const liveWorld = new LiveWorld();
const vehicles = new RemoteVehicles(scene, liveWorld.vehicles);
const carLights = new CarLights(liveWorld.vehicles, (id) => vehicles.braking(id));
player.cars = vehicles.footprints();
const myCar = new OwnCar(
  vehicles,
  liveWorld.vehicles,
  MAP,
  () => client.playerId,
  (lost) => cameraFeel.jolt(lost / CRASH_JOLT),
);
// A driver's car wears their paint, for everyone to see.
vehicles.paintOf = (driver) =>
  (driver === client.playerId ? looksTable[String(driver)] : remotes.lookOf(driver))?.paint;
const driverIds = new Set<number>();
const riders = new Map<number, RiderPose>();
if (MAP.parkedCars?.length)
  loadCarAssets()
    .then((cars) => vehicles.setAssets(cars))
    .catch((error: unknown) => console.warn('car models unavailable', error));
const serverClock = new SnapshotClock();
const hud = new Hud(
  document.body,
  () => {
    const key = bindings.keys('use')[0];
    return key ? keyLabel(key) : '–';
  },
  i18n.t('hud.wasted'),
);
// GTA's words on screen (Phase 51): where you are, the car you took, a mission starting, busted.
const placeCard = new PlaceCard();
const placeWatch = new PlaceWatch();
const missionTitle = new MissionTitle();
const missionWatch = new MissionWatch(i18n);
const busted = new BustedView(i18n);
document.body.append(placeCard.root, missionTitle.root, busted.root);
let wasAboard = false;
const rankView = new RankView(document.body);
const skillTree = new SkillTreeView(i18n);
document.body.appendChild(skillTree.root);
const wardrobeView = new WardrobeView(
  i18n,
  (slot, id) => client.sendJson({ t: 'set_look', slot, id }),
  // Who to be is only a question where there are people to choose from.
  players?.people ? portraitOf : undefined,
);
document.body.appendChild(wardrobeView.root);
const contractsView = new ContractsView(i18n);
document.body.appendChild(contractsView.root);
const squadView = new SquadView(i18n, (m) => client.sendJson(m));
document.body.append(squadView.hud, squadView.panel);
const police = new PoliceScene(scene, i18n, {
  skyWay: () => skyWay,
  toast: (text) => hud.toast(text),
  rotor: (at) => audio.rotor(at),
});
document.body.append(police.stars.root, police.arrest.root);
vehicles.leftLit = (id) => police.lights.leftLit(id);
const collectionView = new CollectionView(i18n);
document.body.append(collectionView.panel);
const actsView = new ActsView(i18n);
document.body.append(actsView.root);
let intelGuards: readonly { x: number; z: number }[] = [];
let roadblocks: readonly { x: number; z: number }[] = [];
const sceneView = new SceneView(i18n, { onStart: () => pointer.release() });
const barkView = new BarkView();
document.body.append(sceneView.root, barkView.root);
// Enter shows the next line of a scene; Escape (below) skips it.
window.addEventListener('keydown', (event) => {
  if (sceneView.playing && event.code === 'Enter') sceneView.advance();
});
const ghostArt = new GhostRenderer(scene);
const leaderboardView = new LeaderboardView(i18n);
document.body.append(leaderboardView.panel);
const killCam = new KillCamView(i18n);
document.body.append(killCam.root);
const teamBadge = new TeamBadge(i18n);
document.body.append(teamBadge.root);
const cityDbView = new CityDbView(i18n, (m) => client.sendJson(m));
document.body.append(cityDbView.panel);
let intelPins: readonly { id: number; x: number; z: number; label?: string }[] = [];
const storyView = new StoryView(i18n);
document.body.append(storyView.panel);
const payoutView = new PayoutView(i18n);
/** The payout table puts itself away after this long. */
const PAYOUT_MS = 9_000;
let payoutTimer: ReturnType<typeof setTimeout> | undefined;
// The few big moments, and your part in the squad's heist (Phase 46).
const moments = new Moments(i18n, (amount) => theme.money(amount));
const crewPlan = new CrewPlan(i18n, () => squadView.role);
document.body.append(moments.card.root, crewPlan.root);
/** The player clicked into the game or pressed a key (some browsers refuse the mouse lock itself). */
let engaged = false;
renderer.domElement.addEventListener('click', () => (engaged = true), { once: true });
window.addEventListener('keydown', () => (engaged = true), { once: true });
/** Somebody new starts in the middle of a getaway, once (46.1); never where a test places you. */
const opening = new OpeningRun({
  storage,
  allowed: !tutorial && !atParam,
  ask: () => client.sendJson({ t: 'opening' }),
  aim: (to) => {
    objective = to && { x: to.x, y: 0, z: to.z };
    jobBeacon.setTarget(objective);
  },
});
/** You lie dead: the street goes grey until you are back. */
let down = false;
document.body.append(payoutView.panel);
const boardView = new BoardView(i18n, (m) => client.sendJson(m));
document.body.append(boardView.panel);
const approachBadge = new ApproachBadge(i18n);
document.body.append(approachBadge.root);
let stealthOn = false;
const jobView = new JobView(i18n);
const jobBeacon = new TutorialBeacon();
scene.add(jobBeacon.object);
document.body.append(jobView.root);
const shopView = new ShopView(i18n, (m) => client.sendJson(m));
document.body.append(shopView.panel, shopView.bar);
/** Rivals the squad's lookout can see (minimap). */
let radarFoes: readonly { x: number; z: number }[] = [];
/** True while the open question is a duel's, so the pop-up is closed when the draw ends. */
let duelTaskOpen = false;
const duelView = new DuelView(i18n, {
  onDraw: () => {
    pointer.release();
    duelTaskOpen = true;
    void sqlTasks.start({ key: 'duel:draw', label: i18n.t('duel.task'), group: 'Duel' });
  },
  onEnd: () => {
    if (!duelTaskOpen) return;
    duelTaskOpen = false;
    sqlPanel.close();
  },
});
document.body.appendChild(duelView.root);
// The street crowd (Phases 29.1 and 43): scenery that runs, dives and gets knocked over. Not part of the game.
const crowdSettings = () => liveWorld.atmosphere.crowd;
const streetLife = MAP.city
  ? new StreetLife(
      scene,
      MAP.city,
      {
        realLight: effects,
        settings: crowdSettings,
        vehicles: liveWorld.vehicles,
        cars: () => vehicles.drawn(),
        playerAt: (id) => {
          if (id === client.playerId) return { at: drawPos, yaw: input.currentYaw };
          const at = remotes.positionOf(id);
          return at && { at, yaw: remotes.facingOf(id) };
        },
        isOfficer: (id) => remotes.uniformOf(id) !== undefined,
        onShout: (x, z) => audio.shout(x, z),
        onKnock: (x, z) => {
          street.sparks(x, 0.6, z, 14, 5);
          street.dust(x, 0.4, z);
        },
      },
      String(MAP.id ?? 'city'),
    )
  : undefined;
const { clips: moves } = players ?? {};
if (streetLife && players && moves) {
  for (const { body, ...who } of players.street)
    streetLife.addBody(bakePedestrian(body, moves, who));
  if (players.people) streetLife.expect(STREET.length);
}
/** The rest of the street's people, one after the other so that no frame waits for two of them. */
const cameraAhead = new Vector3();
const frameBegins = () => new Promise(requestAnimationFrame);
async function callInTheStreet(): Promise<void> {
  if (!streetLife || !players?.people || !moves) return;
  for (const name of STREET.slice(FIRST_STRANGERS)) {
    try {
      const { body, ...who } = await loadStranger(name);
      streetLife.addBody(await bakeMeanwhile(frameBegins, body, moves, who));
    } catch (error) {
      console.warn(`${name} unavailable`, error);
    }
  }
}
/** The players grow sharper while the match runs, you first: it is your back you look at. */
async function sharpenThePlayers(): Promise<void> {
  if (!players?.people) return;
  const { people, bodies } = players;
  const mine = myPerson ?? people[Math.abs(mySeed) % people.length];
  for (const person of [...people].sort((a, b) => Number(b === mine) - Number(a === mine))) {
    const body = bodies[people.indexOf(person)];
    try {
      if (body) sharpen(body, await loadFiner(person));
    } catch (error) {
      console.warn(`no finer ${person}`, error);
    }
  }
}
const leagueView = new LeagueView(i18n);
document.body.appendChild(leagueView.root);
/** How everyone looks, as the server last said (cosmetics). */
let looksTable: Readonly<Record<string, LookView>> = {};
const bankingProgress = new BankingProgress(hud);
// The minimap: every bank's vault progress (flashing while its alarm rings), safehouses, loose cash.
const minimap = new MinimapView(hud.root, MAP);
// The full-screen map (M): the whole city, north up; the game keeps running behind it.
const fullMap = new FullMapView(document.body, MAP);
// Your profile (P): two live radars. At the end of a round a card shows this round over all time.
const profileAll = new ProfileView('all');
const profilePanel = h('div', { class: 'profile-panel', attrs: { hidden: '' } }, profileAll.root);
const review = new ReviewView();
const shareCard = new ShareCardView(i18n);
const reviewPanel = h(
  'div',
  { class: 'profile-panel', attrs: { hidden: '' } },
  shareCard.root,
  review.root,
);
// The round card is drawn from what this player already sees, once the round has ended.
let roundsSeen = 0;
let lastRoundEnd: Extract<RoundMessage, { phase: 'ended' }> | undefined;
let lastReview: ReviewMessage | undefined;
let shareConfig: ProgressMessage['share'];
const refreshShareCard = (): void => {
  const end = lastRoundEnd;
  const mine = end?.standings.find((s) => s.id === client.playerId);
  if (!end || !mine || !shareConfig) return;
  shareCard.update(
    {
      name: mine.name,
      round: lastReview?.round ?? roundsSeen,
      rank: end.standings.indexOf(mine) + 1,
      players: end.standings.length,
      banked: mine.banked,
      kills: mine.kills,
      awards: end.awards.filter((a) => a.playerId === client.playerId),
      items: lastReview?.items ?? [],
    },
    shareConfig,
  );
};
const profileRound = new ProfileView('round');
const profileCard = h(
  'div',
  { class: 'profile-card-round', attrs: { hidden: '' } },
  profileRound.root,
);
document.body.append(profilePanel, profileCard, reviewPanel);
let latestProfile: ProfileMessage | undefined;
const hospital = hospitalMarker(MAP);
const vaultAlerts = new VaultAlerts(DEFAULT_AUDIO_SETTINGS.alarmSeconds);
/** Redraw the minimap at most this often (ms): it is a glance, not a view. */
const MINIMAP_EVERY_MS = 33;
let lastMinimap = 0;
/** Who has a bounty on them, as last posted by the server. */
let wanted: readonly WantedView[] = [];
const scoreboard = new ScoreboardView(document.body, () => client.playerId);
const roundUi = new RoundUi(scoreboard);
const tracers = new Tracers(scene);
// Smoke, fire, sparks and tyre marks: made here from what happens, never sent.
const street = new StreetEffects(scene, Math.random, {
  grid: lightGrid,
  distances: postFx.distances,
  floor: (x, y, z) => y - (raycastMap(MAP, x, y, z, 0, -1, 0, 30) ?? y),
});
const carEffects = new CarEffects(street, liveWorld.vehicles, {
  map: MAP,
  loose: (x, z) => outskirts?.loose(x, z) ?? false,
  onLand: (car, fall) => {
    audio.landed(car, fall);
    if (car.id === myCar.carId) cameraFeel.jolt(Math.min(0.6, fall * 0.05));
  },
});
const carDebris = new CarDebris(scene, () => MAP);
vehicles.onWreck = (car, model) => carDebris.burst(car, model);
const drawPos = { x: 0, y: 0, z: 0 };
const downView = new DownView(MAP, () => reducedMotion(settings.current));
const cameraFeel = new CameraFeel(() => reducedMotion(settings.current));
/** ?turn=<radians> turns your body away from the camera, to inspect poses from the side or front. */
const me = new OwnBody(scene, createRig(0), cameraFeel, spawn.yaw, Number(params.get('turn') ?? 0));
const fallen = new FallenBodies(scene, createRig, () => new MapObstacles(() => MAP));
/** Who was just hit by what: which way they fall. */
const blows = new Blows((id) => (id === client.playerId ? drawPos : remotes.positionOf(id)));
const guns = () => loadGuns().catch((error) => console.warn('guns unavailable', error));
// Nobody joins a match to look at a view, and the street belongs in it.
if (spot) void guns();
if (spot) void callInTheStreet().then(sharpenThePlayers);
let lawCalled = false;
/** Play has started: now the guards and officers may take up the connection. */
function callInTheLaw(): void {
  if (lawCalled || !players?.people) return;
  lawCalled = true;
  void guns();
  void sharpenThePlayers().then(callInTheStreet);
  loadLaw().then(
    (bodies) => {
      law = bodies;
      remotes.redress();
      streetLife?.setOfficer(bakePedestrian(bodies.police, players.clips, { uniformed: true }));
    },
    (error: unknown) => console.warn('uniforms unavailable, guards look like anybody', error),
  );
}
/** Which person you are: the one everybody else sees you as, by player number or by choice. */
let mySeed = 0;
let myPerson: Person | undefined;
function beMyself(): void {
  const person = looksTable[String(client.playerId)]?.person;
  if (!players?.people || (client.playerId === mySeed && person === myPerson)) return;
  mySeed = client.playerId;
  myPerson = person;
  me.become(createRig(mySeed, { person }));
  dressForInspection();
}
/** Somebody was put down: they fall where they stood. Drivers are inside a car, so nothing falls. */
function layDown({ killer, victim: id }: KillEvent): void {
  const byCar = driverIds.has(killer) || (killer === client.playerId && myCar.aboard);
  const blow = blows.take(id, killer, byCar, performance.now());
  if (id === client.playerId) {
    const { vx, vz } = player.body;
    if (!myCar.aboard)
      fallen.add(mySeed, drawPos, me.yaw, looksTable[String(id)], undefined, {
        velocity: new Vector3(vx, 0, vz),
        blow,
      });
    return;
  }
  const at = remotes.positionOf(id);
  const moving = remotes.velocityOf(id);
  if (at && !driverIds.has(id))
    fallen.add(id, at, remotes.facingOf(id), remotes.lookOf(id), remotes.uniformOf(id), {
      velocity: new Vector3(moving?.vx, 0, moving?.vz),
      blow,
    });
}
// The tutorial's card and its "go here" beacon; the server says which step the player is on.
const guide = tutorial
  ? new TutorialGuide(document.body, {
      onPlay: () => (location.search = realMatchSearch(location.search)),
      storage,
    })
  : undefined;
const beacon = tutorial ? new TutorialBeacon() : undefined;
if (beacon) scene.add(beacon.object);
let objective: { readonly x: number; readonly y: number; readonly z: number } | undefined;
let tutorialStep = 0;
// ?debug draws the server's hit-boxes around other players.
const hitboxes = params.has('debug')
  ? new HitboxDebug(scene, DEFAULT_COMBAT_SETTINGS, DEFAULT_MOVEMENT_SETTINGS)
  : undefined;
const playerName = params.get('name') ?? 'Player';
// Sound: made in code on a thread of its own; silent until the first click or key press (browsers
// insist). ?mute starts muted.
const sound = new GestureAudio(
  DEFAULT_AUDIO_SETTINGS,
  undefined,
  undefined,
  params.has('mute'),
  new CityAcoustics(MAP),
);
prepareSounds(new Worker(new URL('./audio/soundWorker.ts', import.meta.url), { type: 'module' }));
for (const gesture of ['pointerdown', 'keydown'] as const)
  window.addEventListener(gesture, () => sound.start());
const hud0 = new CaptionView(document.body, undefined, undefined, undefined, i18n.t);
const heard = new CaptionedAudio(
  sound,
  (caption) => hud0.show(caption),
  () => settings.current.access.subtitles,
);
setInterval(() => hud0.tick(), 500);
const audio = new GameAudio({
  out: heard,
  settings: DEFAULT_AUDIO_SETTINGS,
  vehicles: liveWorld.vehicles,
  map: MAP,
  myId: () => client.playerId,
  positionOf: (id) => remotes.positionOf(id),
  weaponOf: (id) => remotes.weaponOf(id),
});
// The guns' numbers: the server sends its own on join (an admin may have retuned them).
const weaponTable = new WeaponTable();
/** What right answers do to the street (45.3). */
const hacks = new HackScene({
  scene,
  map: MAP,
  effects: street,
  feel: cameraFeel,
  placeOf: (id) => (id === client.playerId ? player.body : remotes.positionOf(id)),
  me: () => player.body,
  calm: () => reducedMotion(settings.current),
});
const gunfire = new Gunfire(scene, street, () => camera.position);
const carTarget = new CarTarget(() => vehicles.models());
const impacts = new Impacts(
  scene,
  street,
  MAP,
  () => vehicles.footprints(),
  () => camera.position,
  () => [carTarget, ...[streetLife?.props.fronts, cityArt?.target].filter((t) => t !== undefined)],
);
const gunPlace: GunPlace = { muzzle: new Vector3(), breech: new Vector3(), way: new Vector3() };
/** Everybody's shots of this frame, from where their guns are now. */
function showShots(): void {
  const show = (rig: CharacterRig, weapon: string | undefined) => {
    if (!rig.takeShot?.() || !rig.gunPlace?.(gunPlace)) return;
    nextFlash();
    gunfire.shot(weapon, gunPlace);
  };
  show(me.rig, WEAPON_IDS[me.held - 1]);
  for (const [id, rig] of remotes.bodies()) show(rig, WEAPON_IDS[remotes.weaponOf(id) - 1]);
}
const feedback = new CombatFeedback({
  hud,
  tracers,
  map: MAP,
  movement: DEFAULT_MOVEMENT_SETTINGS,
  combat: DEFAULT_COMBAT_SETTINGS,
  weapons: weaponTable,
  onLocalShot: (weapon) => {
    audio.localShot(weapon);
    // Recoil: the view jumps; pulling it back down is the player's job.
    const kick = weaponTable.get(weapon)?.recoil ?? 0;
    input.kick(kick);
    me.fired(kick);
  },
  onLocalPunch: () => me.punched(),
  onDryFire: () => audio.dryFire(),
  onReload: (changing) => {
    audio.reload(changing);
    me.reloading(changing);
  },
  onImpact: (end, person, from, shooter) => {
    const gun = shooter === client.playerId ? me.held : remotes.weaponOf(shooter);
    impacts.bullet(end, person, from, forceOf(WEAPON_IDS[gun - 1]));
  },
  cars: () => vehicles.footprints(),
  myId: () => client.playerId,
  myName: () => playerName,
  nameOf: (id) => remotes.nameOf(id),
  positionOf: (id) => remotes.positionOf(id),
  muzzleOf: (id) => {
    const rig = id === client.playerId ? me.rig : remotes.bodyOf(id);
    return rig?.gunPlace?.(gunPlace) ? gunPlace.muzzle : undefined;
  },
});
// The client opens nothing yet: it connects at the end of this file, once everything that reacts to
// the server exists (the first messages arrive right after joining) and the city can be drawn.
// Signed in? The account service gives a one-use ticket for each attempt; the server then takes the
// name from the account.
let signedIn = false;
const client = new GameClient(
  () => {
    const socket: GameTransport = new WebSocketGameTransport(gameUrl);
    return lag > 0 ? new DelayedTransport(socket, lag) : socket;
  },
  {
    name: params.get('name') ?? 'Player',
    ticket: async () => {
      const ticket = await account.ticket(classId);
      signedIn = ticket !== undefined;
      return ticket;
    },
  },
);
const rejoin = new Rejoin({
  reachable: () => answers([server.http('/lobby'), location.href]),
  reload: () => location.reload(),
  storage: sessionStorage,
  show: (state) =>
    playPrompt.setNotice(() =>
      state.kind === 'countdown'
        ? i18n.t('connection.rejoining', { seconds: state.seconds })
        : i18n.t(state.kind === 'waiting' ? 'connection.waiting' : 'connection.gaveUp'),
    ),
});
client.subscribe({
  welcome: (message) => {
    const next = followServerMap(MAP.id, message.mapId, location.search);
    if (next) location.search = next;
    beMyself();
    callInTheLaw();
  },
  snapshot: (snapshot) => {
    me.health(snapshot.self.hp);
    if (photo.isOpen && snapshot.self.hp < (latestSelf?.hp ?? 0)) {
      photo.close();
      hud.toast(i18n.t('photo.hurt'));
    }
    latestSelf = snapshot.self;
    me.hold(snapshot.self.weapon);
    const serverMs = (snapshot.tick * 1000) / client.tickRate;
    vehicles.onSnapshot(serverMs, snapshot.vehicles, snapshot.vehiclesRemoved);
    myCar.sync(snapshot.self.vehicle, snapshot.ackSeq);
    // At the wheel the body just rides along; on foot it is predicted and reconciled.
    if (myCar.aboard) predicted.follow(snapshot.self);
    else predicted.reconcile(snapshot.self, snapshot.ackSeq);
    feedback.onSnapshot(snapshot.self, performance.now() / 1000, snapshot.ackSeq);
    audio.onHealth(snapshot.self.hp, (snapshot.self.flags & Flag.Alive) !== 0);
    serverClock.observe(snapshot.tick, client.tickRate, performance.now());
    remotes.onSnapshot(serverMs, snapshot.entities, snapshot.removed);
  },
  event: (event) => {
    remotes.onEvent(event);
    feedback.onEvent(event);
    audio.onEvent(event);
    streetLife?.onEvent(event);
    blows.onEvent(event, performance.now());
    if (event.e === 'kill') layDown(event);
    if (event.e === 'blast') {
      impacts.blast(event);
      const away = Math.hypot(event.x - drawPos.x, event.z - drawPos.z);
      cameraFeel.jolt(1 - away / BLAST_FELT);
    }
    if (event.e === 'punch' && event.target === client.playerId) me.hit();
    if (event.e === 'shot') {
      if (event.hit !== 'miss' && event.target === client.playerId) me.hit();
    }
  },
  closed: (reason, code) => {
    if (isBroken(code)) {
      void rejoin.start();
      return;
    }
    // The server said why (round under way, match full, out of date): show it and stay on screen.
    const why = reason.replace(/\.+$/, '');
    const signIn = /sign in|ticket/i.test(reason);
    playPrompt.setNotice(() =>
      i18n.t(signIn ? 'connection.signIn' : 'connection.refused', { reason: why }),
    );
  },
  json: (message) => {
    if (challengeApi.handle(message) || interactions.handle(message)) return;
    moments.handle(message);
    if (message.t === 'arrest' && message.state === 'arrested') busted.show();
    if (vehicleControls.handle(message)) return;
    if (message.t === 'vaults') {
      world.applyVaults(message.vaults);
      audio.onVaults(message.vaults);
      vaultAlerts.observe(message.vaults, performance.now() / 1000);
      vaultArt?.onVaults(message.vaults, performance.now() / 1000);
      hacks.onVaults(message.vaults);
    } else if (message.t === 'solved') hacks.onSolved(message);
    else if (message.t === 'round') {
      if (message.phase === 'playing') {
        roundsSeen++;
        lastReview = undefined;
      } else {
        lastRoundEnd = message;
        refreshShareCard();
      }
      // The tutorial has no round to race: its room closes long before the clock would matter.
      if (!tutorial) roundUi.onRound(message, performance.now());
      // The round-end card: this round over everything so far, until the next round begins.
      profileCard.hidden = message.phase !== 'ended' || !latestProfile?.round;
      // Between rounds a signed-in player can plan the next heist (an open brief a teacher marks).
      if (message.phase === 'ended' && signedIn && !tutorial)
        scoreboard.setAction('Plan the next heist ✎', () => {
          pointer.release();
          void sqlTasks.start({
            key: 'brief:plan',
            label: rewardLabel('brief:plan'),
            group: 'Plan',
          });
        });
      else scoreboard.setAction(null);
    } else if (message.t === 'scores') roundUi.onScores(message);
    else if (message.t === 'standing') roundUi.onStanding(message);
    else if (message.t === 'arms') {
      weaponHand.owned = message.owned;
      hud.setArms(message.owned, message.current);
    } else if (message.t === 'weapons') weaponTable.set(message.weapons);
    else if (message.t === 'review') {
      review.update(message);
      lastReview = message;
      refreshShareCard();
      hud.toast('Round review ready — press V');
    } else if (message.t === 'duel') {
      duelView.update(message);
    } else if (message.t === 'acts') {
      actsView.update(message, performance.now());
    } else if (message.t === 'inside') {
      if (message.status === 'call') {
        barkView.show('Inside man', message.text, performance.now());
        // His query is the question: fix it for his tip.
        openTask(`inside:${message.bank}`, message.bank);
      } else
        hud.toast(message.status === 'done' ? 'Fixed. He owes you one.' : 'He hung up. Caught.');
    } else if (message.t === 'ghost') {
      ghostArt.start(message, performance.now());
      hud.toast(
        `${message.mine ? 'Racing your own best' : `Racing ${message.name}’s ghost`}: ${Math.floor(message.seconds / 60)}:${String(message.seconds % 60).padStart(2, '0')}`,
      );
    } else if (message.t === 'ghost_result') {
      ghostArt.stop();
      hud.toast(
        message.record
          ? 'New ghost record!'
          : message.ghost
            ? message.beat
              ? `You beat ${message.ghost.name}’s ghost by ${message.ghost.seconds - message.seconds} s`
              : `${message.ghost.name}’s ghost was ${message.seconds - message.ghost.seconds} s faster`
            : 'Heist done: your run is the first ghost',
      );
    } else if (message.t === 'leaderboard') {
      leaderboardView.update(message);
      hud.toast(leaderboardView.toastFor(message));
    } else if (message.t === 'cheat_info') {
      cheatChord.setCombo(message.combo);
    } else if (message.t === 'killcam') {
      killCam.start(message, performance.now());
    } else if (message.t === 'team') {
      teamBadge.update(message);
    } else if (message.t === 'citydb') {
      cityDbView.update(message);
    } else if (message.t === 'split_state') {
      cityDbView.splitState(message);
    } else if (message.t === 'city_result') {
      cityDbView.answered(message);
    } else if (message.t === 'intel_pins') {
      intelPins = message.pins;
    } else if (message.t === 'scene') {
      opening.after(() => sceneView.play(message));
    } else if (message.t === 'bark') {
      barkView.show(message.speaker, message.text, performance.now());
    } else if (message.t === 'story') {
      storyView.update(message);
      const opens = missionWatch.onStory(message);
      if (opens) missionTitle.show(opens.title, opens.sub);
    } else if (message.t === 'payout') {
      // Beside the action, not in its way: the round goes on (46.2).
      payoutView.show(message);
      clearTimeout(payoutTimer);
      payoutTimer = setTimeout(() => (payoutView.hidden = true), PAYOUT_MS);
    } else if (message.t === 'crew') crewPlan.update(message);
    else if (message.t === 'opening') opening.started(message.to);
    else if (message.t === 'roadblocks') {
      roadblocks = message.posts;
    } else if (message.t === 'intel_guards') {
      intelGuards = message.guards;
    } else if (message.t === 'approach_state') {
      stealthOn = message.mode === 'stealth';
      approachBadge.update(message);
    } else if (message.t === 'job') {
      jobView.update(message, performance.now());
      const opens = missionWatch.onJob(message);
      if (opens) missionTitle.show(opens.title, opens.sub);
      const next = message.status === 'active' ? message.targets[message.index] : undefined;
      objective = next ? { x: next.x, y: 0, z: next.z } : undefined;
      jobBeacon.setTarget(objective);
      if (message.status === 'claim') openTask(`job:${message.kind}`, '');
    } else if (message.t === 'discovery') {
      fullMap.explored = new Set(message.districts);
    } else if (message.t === 'caches') {
      cacheBeacons.apply(message.caches);
      if (message.found)
        hud.toast(`Hidden cache found! +$${message.found.amount.toLocaleString('en-US')}`);
    } else if (message.t === 'collection') {
      chipBeacons.apply(message.near);
      collectionView.update(message);
      const card = message.found.find((f) => f.id === message.latest);
      if (card) hud.toast(`Data chip: ${card.title}`);
    } else if (message.t === 'shop') {
      shopView.update(message);
    } else if (police.handle(message)) {
      // Stars, searches, spikes, helicopters and arrests show themselves.
    } else if (message.t === 'squad') {
      squadView.update(message);
      scoreboard.mySquad = message.squad;
    } else if (message.t === 'radar') {
      radarFoes = message.foes;
    } else if (message.t === 'season') {
      wardrobeView.updateSeason(message);
    } else if (message.t === 'league') {
      leagueView.update(message);
    } else if (message.t === 'contracts') {
      contractsView.update(message);
      if (message.completed?.length) hud.toast(i18n.t('contracts.completed'));
    } else if (message.t === 'wardrobe') {
      wardrobeView.update(message);
    } else if (message.t === 'looks') {
      looksTable = message.looks;
      remotes.setLooks(message.looks);
      beMyself();
      me.setLook(looksTable[String(client.playerId)] ?? {});
    } else if (message.t === 'skills') {
      skillTree.update(message.skills);
    } else if (message.t === 'progress') {
      rankView.update(message);
      if (message.share) shareConfig = message.share;
    } else if (message.t === 'profile') {
      latestProfile = message;
      profileAll.update(message);
      profileRound.update(message);
    } else if (message.t === 'world') {
      liveWorld.apply(message);
      setRewardIcons(message.rewardIcons);
    } else if (message.t === 'feed') {
      const line = feedText(message.item, client.playerId);
      hud.addEvent(line.text, line.tone);
    } else if (message.t === 'bounties') wanted = message.wanted;
    else if (message.t === 'banking') bankingProgress.handle(message, performance.now());
    else if (message.t === 'loot') loot.apply(message.add, message.remove);
    else if (message.t === 'purse') {
      hud.setPurse(message.carried, message.banked);
      opening.carrying(message.carried);
      carriedCash = message.carried;
      audio.onPurse(message.carried, message.banked);
      player.speedScale = message.speed;
      me.setCarrying(message.carried > 0 || params.has('bag'));
    } else if (message.t === 'notice') hud.toast(message.text);
    else if (message.t === 'tutorial') {
      if (message.step > tutorialStep)
        hud.toast(`Done: ${TUTORIAL_STEPS[message.step - 1]?.title ?? 'step'}`);
      tutorialStep = message.step;
      guide?.show(message.step);
      objective = tutorialTarget(message.step);
      beacon?.setTarget(objective);
      // The last card has a button: give the mouse back to press it.
      if (message.step >= TUTORIAL_STEPS.length) pointer.release();
    }
  },
});
// The SQL pop-up lives on the game connection: the server decides what each task is worth.
const challengeApi = new ChannelChallengeApi({ send: (message) => client.sendJson(message) });
const sqlPanel = new SqlPanel(document.body);
const weaponHand = new WeaponHand({
  held: () => me.held,
  equip: (weapon) => client.sendJson({ t: 'equip', weapon }),
});
// What the player can ask for depends on their situation; this is rebuilt each time the menu opens.
let latestSelf: SelfState | undefined;
let carriedCash = 0;
const taskContext = () => {
  const self = latestSelf;
  const weapon = self ? weaponFromWire(self.weapon) : undefined;
  const anchor = nearestAnchor(MAP, player.body.x, player.body.y, player.body.z);
  const spec =
    anchor?.kind === 'vault_console'
      ? MAP.vaults?.find((v) => v.consoleId === anchor.id)
      : undefined;
  const view = spec ? world.vaults.find((v) => v.id === spec.id) : undefined;
  return {
    alive: feedback.isAlive,
    hp: self?.hp ?? DEFAULT_COMBAT_SETTINGS.maxHp,
    maxHp: DEFAULT_COMBAT_SETTINGS.maxHp,
    owned: weaponHand.owned,
    weapon,
    // The magazine and the spare ones together: a refill fills all of it.
    ammo: (self?.ammo ?? 0) + (self?.spare ?? 0),
    magSize: (weaponTable.get(weapon)?.magSize ?? 0) * (1 + DEFAULT_COMBAT_SETTINGS.spareMagazines),
    ...(view ? { vault: view } : {}),
  };
};
const sqlTasks = new SqlPanelController({
  panel: sqlPanel,
  api: challengeApi,
  tasks: () => buildTaskOptions(taskContext()),
  drafts: new StorageDraftStore(sessionStorage),
  onHintCharged: (hint) => hud.toast(`Hint revealed (cost ${hint.cost})`),
});
// The cheat code (Phase 37): the server says which keys open the prompt, and only where it can work.
const cheatPrompt = new CheatPrompt(i18n, (code) => sqlTasks.cheat(code));
document.body.append(cheatPrompt.root);
const cheatChord = new ChordWatcher([], () => {
  if (cheatPrompt.isOpen) cheatPrompt.close();
  else if (sqlTasks.hasOpenTask) cheatPrompt.open();
});
cheatChord.attach(window);
// A vault door opening changes what everyone collides with.
world.onChange((map, closedDoors) => {
  myCar.setMap(map);
  vehicles.map = map;
  player.setMap(map);
  rig.setMap(map);
  carRig.setMap(map);
  feedback.setMap(map);
  impacts.setMap(map);
  setClosedDoors(mapObject, closedDoors);
});
// F uses whatever is in reach (lift, vault console…); the server decides if it works.
function openTask(rewardKey: string, target: string): void {
  // The panel needs the mouse (the world keeps running behind it).
  pointer.release();
  void sqlTasks.start({
    key: rewardKey,
    label: rewardLabel(rewardKey),
    group: rewardKey.split(':')[0] ?? 'Task',
    target,
  });
}
const interactions = new Interactions({
  map: MAP,
  send: (message) => client.sendJson(message),
  view: hud,
  onOpenBoard: (board, kinds) => {
    pointer.release();
    boardView.open(board, kinds);
  },
  onOpenShop: () => {
    pointer.release();
    shopView.open();
  },
  onOpenTask: (rewardKey, target) => openTask(rewardKey, target),
});
// F uses what is in reach; the number keys hold a gun you own (the server confirms in the next snapshot).
const settingsPanel = new SettingsPanel(settings, i18n);
const screens = new Screens(() => pointer.release())
  .add('review', reviewPanel, { mouse: false })
  .add('profile', profilePanel, {
    mouse: false,
    shown: () => latestProfile && profileAll.update(latestProfile),
  })
  .add('skills', skillTree)
  .add('squad', squadView)
  .add('leaderboard', leaderboardView)
  .add('citydb', cityDbView)
  .add('story', storyView)
  .add('collection', collectionView)
  .add('league', leagueView)
  .add('contracts', contractsView)
  .add('wardrobe', wardrobeView)
  .add('shop', shopView)
  .also(boardView, payoutView);
// Every screen behind one key (45.1). It is worked with the arrows, so you can walk and look meanwhile.
const phone = new PhoneView(
  i18n,
  (action) => hotkeys.trigger(action),
  (open) => {
    document.body.classList.toggle('phone-out', open);
    // One thing in your hands at a time: the question waits in its bar, its clock running.
    if (open) sqlPanel.minimise();
    showPhoneInHand();
  },
);
document.body.append(phone.root);
/** Photo mode (64.5): the camera in your own hand, and the picture yours to keep. */
const photo = new PhotoMode({
  map: MAP,
  i18n,
  isKey: (action, code) => bindings.keys(action).includes(code),
  isHeld: (action) => input.isHeld(action),
  onToggle: (open) => {
    document.body.classList.toggle('taking-photo', open);
    if (open) phone.setOpen(false);
    hotkeys.setPaused(open);
    input.setStill(open);
    input.setPointing(open ? photo.point : undefined);
  },
  develop: (look, focus) => {
    postFx.setLook(look);
    postFx.setFocus(focus);
  },
  effects: postFx.effects,
  shutter: () => sound.play('shutter'),
  sharpen: (on) => {
    sharpestNow = on;
    resize();
  },
  onSaved: () => hud.toast(i18n.t('photo.saved')),
  canvas: renderer.domElement,
});
document.body.append(photo.root);
renderer.domElement.addEventListener('mousedown', (e) => {
  if (pointer.locked && e.button === 0) photo.shoot();
});
window.addEventListener(
  'keydown',
  (e) => {
    if (e.repeat || isTyping(e.target) || !(photo.key(e.code) || phone.key(e.code))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  },
  true,
);
/** You hold the phone while you browse it or work on a question, and everybody can see you do. */
const showPhoneInHand = (): void => me.setPhone(phone.isOpen || sqlPanel.state === 'open');
sqlPanel.onStateChange(() => {
  if (sqlPanel.state === 'open') phone.setOpen(false);
  showPhoneInHand();
});
const hotkeys = new Hotkeys(window, bindings)
  .onAction('tasks', () => {
    pointer.release();
    sqlTasks.pick();
  })
  .holdAction('scoreboard', (down) => scoreboard.setBoardVisible(down))
  .onAction('map', () => fullMap.toggle())
  .onAction('approach', () =>
    client.sendJson({ t: 'approach', mode: stealthOn ? 'loud' : 'stealth' }),
  )
  .onAction('settings', () => {
    pointer.release();
    settingsPanel.toggle();
  })
  .onAction('phone', () => phone.toggle())
  .bind(['Escape'], () => {
    fullMap.setOpen(false);
    phone.setOpen(false);
    // Esc left the editor, or the panel never had the keyboard: the next one puts it away.
    sqlPanel.minimise();
    screens.closeAll();
    sceneView.skip();
  })
  .onAction('radio', () => {
    if (!myCar.aboard) return;
    const n = audio.nextStation();
    hud.toast(
      n === 0 ? i18n.t('radio.off') : `♪ ${DEFAULT_AUDIO_SETTINGS.radioNames[n - 1] ?? ''}`,
    );
  })
  .onAction('photo', () => {
    if (feedback.isAlive && sqlPanel.state !== 'open')
      photo.open(camera, drawPos, camera.rotation.y, camera.rotation.x);
  })
  .onAction('mute', () => hud.toast(sound.toggleMute() ? 'Sound off' : 'Sound on'))
  .onAction('use', () => {
    if (!feedback.isAlive) return;
    // A lift, vault or safehouse in reach comes first; otherwise the key is for cars.
    if (vehicleControls.available && !interactions.hasTarget) void vehicleControls.use();
    else void interactions.use();
  });
// One short tip when it helps, instead of a wall of keys (45.4).
const coach = new Coach(i18n, (action) => bindings.keys(action), storage);
document.body.append(coach.root);
hotkeys.watch((action) => coach.did(action));
let walked = false;
let playedFor = 0;
for (const action of screens.actions) hotkeys.onAction(action, () => screens.toggle(action));
// The number keys hold a gun you own (the server confirms in the next snapshot).
WEAPON_IDS.forEach((weapon, i) =>
  hotkeys.onAction(`weapon${i + 1}` as 'weapon1', () => {
    weaponHand.toggle(weapon);
  }),
);
// Every gun behind one key (42.3): while it is held the mouse or the stick points at the wheel.
const weaponWheel = new WeaponWheel(document.body, (weapon) => weaponHand.hold(weapon));
const showWheel = (open: boolean): void => {
  if (open && feedback.isAlive) weaponWheel.open(weaponHand.owned, weaponHand.current);
  else weaponWheel.close(true);
  input.setPointing(weaponWheel.isOpen ? (dx, dy) => weaponWheel.point(dx, dy) : undefined);
};
hotkeys
  .holdAction('wheel', showWheel)
  .onAction('wheel', (code) => {
    // A tap on a touch screen: opens it, or shuts it again.
    if (code === '') showWheel(!weaponWheel.isOpen);
  })
  .onAction('cover', () => input.cover.press());
window.addEventListener(
  'wheel',
  (e) => {
    if (photo.isOpen) photo.zoom(Math.sign(e.deltaY));
    else if (pointer.locked && e.deltaY !== 0) weaponHand.cycle(e.deltaY > 0 ? 1 : -1);
  },
  { passive: true },
);
const aimAssist = new AimAssist(
  input,
  () => ({
    eye: aimOrigin(player.body, input.currentYaw, DEFAULT_MOVEMENT_SETTINGS),
    yaw: input.currentYaw,
    pitch: input.currentPitch,
    aiming: input.aiming && me.held > 0 && !myCar.aboard,
    targets: aimTargets,
  }),
  () => settings.current.gamepad.aimAssist,
);
/** People a thumb may be helped to aim at: alive, seen from here, and not on your side. */
function* aimTargets(): Iterable<AimTarget> {
  const eye = aimOrigin(player.body, input.currentYaw, DEFAULT_MOVEMENT_SETTINGS);
  for (const p of remotes.poses()) {
    if ((p.flags & Flag.Alive) === 0 || driverIds.has(p.id)) continue;
    if (squadView.members.some((m) => m.id === p.id)) continue;
    const at = { x: p.x, y: p.y + 1.1, z: p.z };
    const dx = at.x - eye.x;
    const dy = at.y - eye.y;
    const dz = at.z - eye.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    if (raycastMap(MAP, eye.x, eye.y, eye.z, dx / d, dy / d, dz / d, d - 0.5) === undefined)
      yield at;
  }
}
// A connected controller plays through the same actions (Phase 22.4).
const gamepad = new GamepadAdapter(
  () => (navigator.getGamepads ? [...navigator.getGamepads()] : []),
  aimAssist,
  { trigger: (a) => hotkeys.trigger(a), setHeld: (a, down) => hotkeys.setHeld(a, down) },
  () => settings.current.gamepad,
  (step) => weaponHand.cycle(step),
);
// On-screen controls for touch devices (Phase 22.5); shown by the settings and the device.
const touch = new TouchControls(
  document.body,
  aimAssist,
  { trigger: (a) => hotkeys.trigger(a), setHeld: (a, down) => hotkeys.setHeld(a, down) },
  () => settings.current,
  i18n,
);
// Settings that need pushing into the running game (the rest read the store when they need it).
const applySettings = (): void => {
  const s = settings.current;
  input.setLookPreferences(s.look.sensitivity, s.look.invertY);
  aimView.setBaseFov(s.look.fov);
  sound.setChannelVolume('master', s.audio.master);
  sound.setChannelVolume('effects', s.audio.effects);
  sound.setChannelVolume('ambience', s.audio.ambience);
  touch.refresh();
  pinnedSharpness = s.graphics.quality === 'auto' ? undefined : QUALITY_PRESETS[s.graphics.quality];
  resize();
};
settings.subscribe(applySettings);
i18n.onChange(applySettings);
applySettings();
const batcher = new InputBatcher((commands) => client.sendInput(commands));

const vehicleControls = new VehicleControls({
  send: (message) => client.sendJson(message),
  view: hud,
  vehicles,
  isMate: (id) => squadView.members.some((m) => m.id === id),
});

// Move now (prediction); the server confirms or corrects later. Offline play still works.
const loop = new FixedStepLoop(SIM_DT, () => {
  const command = input.sample(player.body.cover > 0);
  const car = feedback.isAlive ? myCar.state : undefined;
  if (car) {
    // At the wheel the stick drives the car, here at once and on the server from the same command.
    myCar.predict(command);
    feedback.onLocalCommand(command, player.body, {
      state: myCar.wire,
      x: car.x,
      z: car.z,
      guns: liveWorld.vehicles.driveBy,
    });
    batcher.push(command);
    return;
  }
  // Dead players do not move (the server ignores their input too); keep sending so it can acknowledge it.
  if (feedback.isAlive) {
    predicted.predict(command);
    feedback.onLocalCommand(command, player.body);
  }
  batcher.push(command);
});

// ?bag previews the carried bag without carrying cash.
if (params.has('bag')) me.setCarrying(true);

// ?pose=back|aim previews the slung or drawn gun without a server (for checking how they look).
const previewPose = params.get('pose');
function dressForInspection(): void {
  // ?lowpoly: your own player with the light body others see beyond 25 m, to judge the LOD.
  if (params.has('lowpoly')) me.rig.setFar(true);
  if (previewPose === 'back' || previewPose === 'aim')
    me.rig.holdItem(createGun(params.get('gun') ?? 'rifle'));
}
dressForInspection();
if (previewPose === 'aim') {
  me.rig.fired();
  for (let i = 0; i < 40; i++) me.rig.update({ speed: 0, crouching: false, onGround: true }, 0.03);
  setInterval(() => me.rig.fired(), 400);
}

// ?perf: `__budget()` in the console lists the triangles in view per part of the scene.
/** While a view is being timed the game itself draws nothing. */
let timing = false;
if (params.has('perf') || spot)
  Object.assign(window, {
    /** What this view costs: `await __time()`. */
    __time: (frames?: number) => {
      timing = true;
      return timeFrames(
        () => {
          renderer.info.reset();
          nextFrame(renderer);
          scene.updateMatrixWorld();
          postFx.render();
        },
        () => graphicsDone(renderer),
        frames,
      ).finally(() => (timing = false));
    },
    __budget: () => sceneBudget(scene, camera),
    __renderer: renderer,
    __scene: scene,
    __camera: camera,
    __postFx: postFx,
    __lighting: lighting,
    __clouds: clouds,
    __game: { player, input, vehicles, myCar, street, impacts, client, streetLife, police },
  });

const stats = new FrameStats();
// The numbers for developers: on the dev server, and with ?perf or ?debug anywhere else.
const overlay = document.createElement('div');
overlay.hidden = !(import.meta.env.DEV || params.has('perf') || params.has('debug'));
overlay.style.cssText =
  'position:fixed;left:8px;top:8px;font:12px ui-monospace,monospace;color:#fff;background:#0008;padding:4px 8px;border-radius:4px;pointer-events:none';
document.body.appendChild(overlay);

const earForward = new Vector3();
const earUp = new Vector3();
/** Cars as audio hears them: the one you drive where your prediction has it, the rest as last sent. */
/** People this near (m) are heard talking. */
const EARSHOT = 24;
function* heardCars(): Iterable<HeardCar> {
  for (const car of vehicles.states()) {
    if (car.id === myCar.carId && myCar.state) {
      const { x, z, speed, slide } = myCar.state;
      yield { ...car, x, z, speed, slide };
    } else yield car;
  }
}
let last = performance.now();
let lastOverlay = 0;
/** Resolves once all in view can be drawn (its shaders made): the moment to show it and connect. */
let cityReady: () => void = () => {};
const wholeCity = new Promise<void>((resolve) => (cityReady = resolve));
let covered = true;
const joinPause = new JoinPause();
const pictures = effects ? new PictureQueue(() => graphicsDone(renderer)) : undefined;
renderer.setAnimationLoop((now) => {
  // Behind the loading screen nothing answers to you: there it is only about getting done.
  if (timing || (!covered && pictures?.full(now))) return;
  const frameMs = now - last;
  last = now;
  stats.push(frameMs);
  renderer.info.reset();
  // While you join, frames say nothing about how fast this machine draws. Without a graphics chip
  // the same goes for as long as the rest of the art arrives.
  const settled =
    client.status !== 'connecting' &&
    client.status !== 'joining' &&
    (effects || later.pending === 0);
  if (settled && !sharpestNow && sharpness.push(frameMs) && !pinnedSharpness && !sharpParam)
    resize();
  aimAssist.update(frameMs / 1000);
  gamepad.update(frameMs / 1000);
  // Never more than the server rewinds: a slow start would otherwise read as a cheat's claim.
  input.setViewLag(
    Math.min(client.rttMs / 2 + INTERP_DELAY_MS, DEFAULT_COMBAT_SETTINGS.maxLagCompMs),
  );
  loop.advance(frameMs / 1000);
  batcher.flush(now);
  predicted.smooth(frameMs / 1000);
  tracers.update(frameMs / 1000);
  hacks.update(frameMs / 1000);
  loot.update(now / 1000);
  cacheBeacons.update(now / 1000);
  chipBeacons.update(now / 1000);
  beacon?.update(now / 1000);
  jobBeacon.update(now / 1000);
  jobView.frame(now);
  ghostArt.update(performance.now());
  actsView.frame(now);
  if ((engaged || !touch.root.hidden) && client.status === 'playing') opening.begin();
  opening.update(frameMs / 1000);
  moments.card.update(frameMs / 1000);
  if (feedback.isAlive === down) {
    down = !down;
    document.body.classList.toggle('is-down', down);
    if (down) moments.died();
  }
  barkView.frame(now);
  playPrompt.setCovered(
    !barkView.root.hidden ||
      !coach.root.hidden ||
      sceneView.playing ||
      sqlPanel.state === 'open' ||
      settingsPanel.isOpen ||
      fullMap.isOpen ||
      phone.isOpen ||
      photo.isOpen ||
      screens.open,
  );
  vaultArt?.update(now / 1000, frameMs / 1000);
  bankingProgress.update(now);
  roundUi.update(now);
  hitboxes?.update(remotes.poses());
  if (serverClock.ready)
    remotes.update(
      serverClock.serverTimeAt(now),
      frameMs / 1000,
      INTERP_DELAY_MS,
      camera.position,
      vehicles.drivers(driverIds),
      vehicles.riders(riders),
    );
  if (serverClock.ready)
    vehicles.update(serverClock.serverTimeAt(now), INTERP_DELAY_MS, camera.position);

  predicted.drawPosition(loop.alpha, drawPos);
  cityArt?.update(camera.position.x, camera.position.z);
  if (city) {
    const at = (myCar.aboard && myCar.state) || player.body;
    const place = placeWatch.update(placeAt(city, at.x, at.z), frameMs / 1000);
    if (place) placeCard.show(place.district, place.street);
  }
  const kind = myCar.aboard ? myCar.wire?.kind : undefined;
  if (myCar.aboard && !wasAboard && kind) placeCard.show(i18n.t(`car.${kind}`));
  wasAboard = myCar.aboard;
  interactions.update(
    player.body.x,
    player.body.y,
    player.body.z,
    feedback.isAlive && !myCar.aboard,
  );
  if (pointer.locked) playedFor += frameMs / 1000;
  walked ||= Math.hypot(player.body.vx, player.body.vz) > 3;
  // The tutorial has its own card for all of this.
  if (pointer.locked && !tutorial)
    coach.update(
      {
        alive: feedback.isAlive,
        moved: walked,
        driving: myCar.aboard,
        armed: me.held > 0,
        hurt: (latestSelf?.hp ?? 100) < 50,
        wanted: police.wanted,
        carrying: carriedCash > 0,
        played: playedFor,
      },
      frameMs / 1000,
    );
  vehicleControls.update(
    player.body.x,
    player.body.z,
    myCar.aboard,
    feedback.isAlive,
    interactions.hasTarget,
  );
  // Aiming: the view zooms to the held gun's zoom (a scope at 3× and more), and look slows with it.
  const held = weaponTable.get(WEAPON_IDS[me.held - 1]);
  const aiming = input.aiming && feedback.isAlive && !myCar.aboard && held !== undefined;
  const zoomed = aimView.update(aiming ? held.aimZoom : 1, frameMs / 1000) * cameraFeel.fovScale;
  const fov = photo.isOpen ? photo.fov : zoomed;
  const aside = viewAside.update(sqlPanel.state === 'open' ? sqlPanel.width : 0, frameMs / 1000);
  if (aside || Math.abs(camera.fov - fov) > 1e-3) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  input.setLookScale(aimView.lookScale);
  hud.setScoped(aimView.scoped);
  const driven = myCar.draw(loop.alpha, frameMs / 1000);
  const carSpec = myCar.spec;
  const seat = riders.get(client.playerId);
  me.update(
    {
      body: player.body,
      at: drawPos,
      alive: feedback.isAlive,
      // Through a scope your own body would fill the view.
      hidden: (myCar.aboard && !seat) || aimView.scoped,
      seat,
      drive: driven &&
        carSpec && {
          speed: driven.speed,
          pace: Math.abs(driven.speed) / carSpec.maxSpeed,
          yaw: driven.yaw,
        },
      aiming,
      yaw: input.currentYaw,
      pitch: input.currentPitch,
    },
    frameMs / 1000,
  );
  fallen.update(frameMs / 1000);

  // Driving: a chase camera behind the car, swinging round after it as it turns.
  if (driven && carSpec)
    chase.update(driven, carSpec, input.isHeld('fire') || input.aiming, frameMs / 1000);
  else {
    chase.leave();
    rig.update(
      drawPos.x,
      drawPos.y,
      drawPos.z,
      input.currentYaw,
      input.currentPitch,
      frameMs / 1000,
      player.body.crouching,
    );
  }
  cameraFeel.apply(camera, camera.rotation.y, camera.rotation.x);
  // The kill-cam: a few seconds from where the player who put you down stood.
  killCam.frame(now, feedback.isAlive);
  if (feedback.isAlive) downView.stop();
  else if (killCam.active(now)) {
    const at = killCam.killerId === undefined ? undefined : remotes.positionOf(killCam.killerId);
    if (at) killCam.place(camera, at, drawPos);
  } else downView.place(camera, drawPos, input.currentYaw, frameMs / 1000);
  if (photo.isOpen) {
    if (feedback.isAlive) photo.update(camera, drawPos, frameMs / 1000);
    else photo.close();
  }
  // Time of day from the match clock, so every player shares one sky (?hour=22 pins it).
  const hour =
    fixedHour ??
    hourAt(serverClock.ready ? serverClock.serverTimeAt(now) : 0, liveWorld.atmosphere);
  if (Math.abs(hour - lighting.state.hour) > SKY_STEP_HOURS) {
    lighting.apply(skyAt(hour));
    postFx.setNight(lighting.state.night);
    cityParts?.setNight(lighting.state.night, hour);
    cityArt?.adverts.setNight(lighting.state.night);
    cityArt?.overhead?.setNight(lighting.state.night);
    streetLife?.props.setNight(lighting.state.night, lighting.state.hour);
    outskirts?.setNight(lighting.state.night, hour);
    facades?.setNight(lighting.state.night);
  }
  // The signals show what the server's cars go by, as late as those cars are drawn.
  streetLife?.props.setClock(
    (serverClock.ready ? serverClock.serverTimeAt(now) - INTERP_DELAY_MS : now) / 1000,
  );
  bankLod.update(player.body.x, player.body.y, player.body.z);
  const room = lightRoomNear(bankLod.rooms, camera.position.x, camera.position.z);
  const rings = (v: { id: string; tier: number }) =>
    v.tier === room?.tier && vaultAlerts.isAlert(v.id, now / 1000);
  ringAlarm(MAP.vaults?.some(rings) ?? false, frameMs / 1000);
  camera.getWorldDirection(earForward);
  earUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
  // Weather from the same clock as the sky (?weather=clear|fog|rain|storm pins it).
  const weather = pinnedWeather(
    weatherPin,
    weatherAt(serverClock.ready ? serverClock.serverTimeAt(now) : 0, MAP.id, liveWorld.atmosphere),
  );
  weatherFx.set(weather);
  blow(frameMs / 1000, weather.rain, reducedMotion(settings.current));
  streetAir?.update(frameMs / 1000, {
    time: now / 1000,
    night: lighting.state.night,
    rain: weather.rain,
    calm: reducedMotion(settings.current),
  });
  audio.update({
    rain: weather.rain,
    night: lighting.state.night,
    people: streetLife?.crowd.count(camera.position, EARSHOT) ?? 0,
    dt: frameMs / 1000,
    listener: { at: camera.position, forward: earForward, up: earUp },
    me: {
      x: player.body.x,
      y: player.body.y,
      z: player.body.z,
      onGround: player.body.onGround,
      crouching: player.body.crouching,
      alive: feedback.isAlive,
      driving: myCar.aboard,
    },
    others: remotes.poses(),
    drivers: driverIds,
    cars: heardCars(),
  });
  if (now - lastMinimap >= MINIMAP_EVERY_MS) {
    lastMinimap = now;
    // Turned the way the camera looks (behind the car when driving).
    const here = { x: drawPos.x, z: drawPos.z, yaw: Math.atan2(-earForward.x, -earForward.z) };
    const markers = [
      ...markersFor(
        MAP,
        world.vaults,
        loot.positions(),
        vaultAlerts,
        now / 1000,
        wanted,
        client.playerId,
      ),
      ...[...cacheBeacons.positions()].map((c): Marker => ({
        kind: 'cache',
        id: `cache-${c.id}`,
        x: c.x,
        z: c.z,
        pinned: false,
      })),
      ...[...chipBeacons.positions()].map((c): Marker => ({
        kind: 'cache',
        id: `chip-${c.id}`,
        x: c.x,
        z: c.z,
        pinned: false,
      })),
      ...mateMarkers(squadView.members),
      ...foeMarkers(radarFoes),
      ...foeMarkers(intelGuards),
      ...(() => {
        const g = ghostArt.position(performance.now());
        return g ? [{ kind: 'ghost', id: 'ghost', x: g.x, z: g.z, pinned: false } as Marker] : [];
      })(),
      ...intelPins.map((p): Marker => ({
        kind: 'intel',
        id: `intel-${p.id}`,
        x: p.x,
        z: p.z,
        ...(p.label ? { name: p.label } : {}),
        pinned: false,
      })),
      ...roadblocks.map((r, i): Marker => ({
        kind: 'roadblock',
        id: `roadblock-${i}`,
        x: r.x,
        z: r.z,
        pinned: true,
      })),
      ...police.markers(),
      ...(crewPlan.door ? [objectiveMarker(crewPlan.door)] : []),
      ...(objective ? [objectiveMarker(objective)] : []),
    ];
    minimap.draw(here, markers, now / 1000);
    if (fullMap.isOpen) fullMap.draw(here, hospital ? [...markers, hospital] : markers, now / 1000);
  }
  camera.getWorldDirection(cameraAhead);
  const level = Math.hypot(cameraAhead.x, cameraAhead.z);
  streetLife?.update(
    // Straight up or down there is no ahead: everybody is drawn.
    {
      x: drawPos.x,
      z: drawPos.z,
      ...(level > 0.3 && { ahead: { x: cameraAhead.x / level, z: cameraAhead.z / level } }),
    },
    frameMs / 1000,
    serverClock.ready ? (serverClock.serverTimeAt(now) - INTERP_DELAY_MS) / 1000 : undefined,
  );
  vehicles.dress(lighting.state.night, camera.position, frameMs / 1000);
  outskirts?.update(frameMs / 1000, weather.rain, camera.position);
  if (lightGrid) {
    lightGrid.begin(camera.position.x, camera.position.z);
    const { night } = lighting.state;
    streetLife?.props.shine(lightGrid);
    cityArt?.overhead?.shine(lightGrid, camera.position);
    carLights.shine(lightGrid, vehicles.drawn(), camera.position, night);
    police.shine(lightGrid, night);
    street.shine(lightGrid);
    lightGrid.end();
    airGlow?.update();
  }
  lighting.frame(camera);
  renderer.toneMappingExposure = lighting.state.exposure;
  weatherFx.frame(
    frameMs / 1000,
    camera,
    momentPin ? Number(momentPin) : serverClock.ready ? serverClock.serverTimeAt(now) : now,
  );
  police.update(vehicles.drawn(), camera.position, frameMs / 1000);
  carEffects.update(vehicles.drawn(), camera.position, frameMs / 1000);
  carDebris.update(frameMs / 1000);
  showShots();
  gunfire.update(frameMs / 1000);
  impacts.update(frameMs / 1000);
  street.update(frameMs / 1000, camera.position);
  lighting.follow((driven && vehicles.modelOf(myCar.carId)?.object) ?? me.rig.object);
  const joining = client.status === 'connecting' || client.status === 'joining';
  if (joinPause.draws(joining, now, frameMs)) {
    warmUp?.before(covered, frameMs);
    clouds?.update(
      renderer,
      coverIn(weather),
      lighting.state.lightDirection,
      frameMs / 1000,
      covered,
    );
    scene.updateMatrixWorld();
    postFx.render();
    pictures?.sent(now);
    warmUp?.after();
    photo.afterFrame();
    if (covered) {
      // What may come into view later is made ready behind the game.
      const left = shaders?.inView ?? 0;
      loading.preparing(left);
      if (left === 0 && !cityOnItsWay && (clouds?.ready ?? true) && (warmUp?.done ?? true))
        cityReady();
    }
  }

  if (now - lastOverlay > 500) {
    lastOverlay = now;
    const { drawCalls: calls, triangles } = renderer.info.render;
    overlay.textContent = `${client.status} · rtt ${client.rttMs.toFixed(0)} ms · players ${remotes.count + 1} · pending ${predicted.pendingCount} · corr ${predicted.lastCorrection.toFixed(3)} m · ${stats.fps.toFixed(0)} fps · worst ${stats.worstMs.toFixed(0)} ms · ${calls} calls · ${(triangles / 1000).toFixed(1)}k tris · fx ${postFx.effects ? 'on' : 'off'} @${(renderer.getPixelRatio() * postFx.scale).toFixed(2)}×`;
  }
});

// Join now (GameClient.connect): on a slow laptop, building the city and compiling its shaders keep
// the page busy for many seconds, and a socket opened before that could not send its join in time.
// A hidden tab draws no frames, so it connects after a few seconds anyway.
const clearStage = players?.people ? dressRehearsal(scene, createRig) : undefined;
await Promise.race([
  wholeCity,
  new Promise((resolve) => setTimeout(resolve, document.hidden ? 5000 : 30_000)),
]);
sound.prepare();
covered = false;
shaders?.startPlaying?.();
loading.done();
clearStage?.();
if (spot) vehicles.onSnapshot(performance.now(), spotCars(spot), []);
else void client.connect();
later.start();
