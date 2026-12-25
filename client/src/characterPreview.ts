import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  type Object3D,
} from 'three';
import { createRenderer } from './render/createRenderer';
import { MASK_SHAPES, WEAPON_IDS, type MaskShape } from '@heist/shared';
import { CharacterModel, PALETTES } from './entities/CharacterModel';
import type { CharacterRig } from './entities/CharacterRig';
import {
  loadLaw,
  loadPeople,
  loadPlainFigures,
  gltfCharacterFactory,
} from './entities/characterAssets';
import { thresholdsFor, type MotionState } from './entities/animation';
import { FLASH_NAME, createGun, loadGuns } from './entities/GunModel';
import { loadCarAssets } from './vehicles/carAssets';
import { DRIVER_BACK, SEAT_HEIGHT, ON_THE_BAR, ON_THE_DRIVER } from './vehicles/RemoteVehicles';

// Development page: everybody you can be, seen from the front, wearing the look in the address.
// ?pose=strafe|back|run|lean|dead|punch|down|fall shows how they move; &gun=<id> puts a gun up,
// ?rack shows all of those (&flash as they fire).
// &law shows the uniforms, &people=plain the plain figures; &clip=<name> plays one clip, &strip=<n> as n moments of it,
// &side looks from the side, &back from behind; ?pose=ride sits on a motorbike (&behind as a passenger).
const params = new URLSearchParams(location.search);
const shape = params.get('mask') as MaskShape | null;
const look = {
  ...(params.get('outfit') ? { outfit: parseInt(params.get('outfit') as string, 16) } : {}),
  ...(shape && MASK_SHAPES.includes(shape)
    ? { mask: { shape, color: parseInt(params.get('maskColor') ?? 'c0392b', 16) } }
    : {}),
};

const { renderer } = await createRenderer({ plain: true });
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new Scene();
scene.add(new AmbientLight(0xffffff, 1.2));
const sun = new DirectionalLight(0xffffff, 2);
sun.position.set(2, 4, -4);
scene.add(sun);
const camera = new PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 50);
camera.position.set(0, 1.4, -6.5);
camera.lookAt(0, 1.0, 0);
// ?zoom=<m>: how far off the faces; &pan=<m> along the row.
const zoom = params.get('zoom');
if (zoom) {
  scene.background = new Color(0x9aa4ad);
  const pan = Number(params.get('pan') ?? 0);
  camera.position.set(pan, 1.65, -Number(zoom));
  camera.lookAt(pan, 1.62, 0);
}

const thresholds = thresholdsFor(4.2, 6.8);
const strip = Number(params.get('strip') ?? 0);
if (strip) {
  // Far enough back for the whole row; a light wall, so dark clothes show.
  scene.background = new Color(0x9aa4ad);
  camera.position.set(
    0,
    1.2,
    -Math.max(5, (strip * 1.35) / (2 * Math.tan(Math.PI / 12) * camera.aspect)),
  );
  camera.lookAt(0, 0.9, 0);
}
const rigs: CharacterRig[] = strip
  ? []
  : [new CharacterModel(PALETTES[0] ?? { shirt: 0, trousers: 0, skin: 0 }, thresholds)];
let clipSeconds = 1;

try {
  const people = await (params.get('people') === 'plain' ? loadPlainFigures() : loadPeople());
  // Guard, officer and SWAT instead of the crew.
  const assets = params.has('law') ? { ...people, bodies: Object.values(await loadLaw()) } : people;
  const clip = assets.clips.get(params.get('clip') ?? '');
  clipSeconds = clip?.duration ?? 1;
  // Standing still is one clip; whatever plays in its place can be looked at on its own.
  const clips = clip ? new Map(assets.clips).set('Idle_Loop', clip) : assets.clips;
  const factory = gltfCharacterFactory({ ...assets, clips }, thresholds);
  // ?who=<n>: which of the people a strip shows.
  const who = Number(params.get('who') ?? 0);
  for (let i = 0; i < (strip || assets.bodies.length); i++) rigs.push(factory(strip ? who : i));
} catch (error) {
  console.warn('glTF characters unavailable', error);
}
rigs.forEach((rig, i) => {
  // A body at yaw 0 faces −z, toward the camera.
  rig.object.rotation.y = params.has('side') ? -Math.PI / 2 : params.has('back') ? Math.PI : 0;
  rig.object.position.x = (i - (rigs.length - 1) / 2) * 1.3;
  rig.setLook?.(look);
  scene.add(rig.object);
});
// For measuring in the browser's console.
(window as unknown as { __rigs: unknown }).__rigs = rigs;
if (params.has('axes')) {
  // Which way are the head bone's axes? red = +x, green = +y, blue = +z, 0.2 m out.
  for (const rig of rigs.slice(1)) {
    const head = (rig as unknown as { bones: Map<string, Object3D> }).bones.get('Head');
    for (const [axis, color] of [
      ['x', 0xff0000],
      ['y', 0x00ff00],
      ['z', 0x0000ff],
    ] as const) {
      const cube = new Mesh(new BoxGeometry(0.06, 0.06, 0.06), new MeshBasicMaterial({ color }));
      cube.position[axis] = 0.2;
      head?.add(cube);
    }
  }
}
const ground = { crouching: false, onGround: true };
const POSES: Readonly<Record<string, MotionState>> = {
  ride: { ...ground, speed: 0, crouching: true },
  strafe: { ...ground, speed: 4.2, heading: Math.PI / 2 },
  back: { ...ground, speed: 4.2, heading: Math.PI },
  run: { ...ground, speed: 6.8, heading: 0 },
  lean: { ...ground, speed: 6.8, heading: 0, lean: 0.2 },
};
const pose = params.get('pose') ?? '';
const still: MotionState = POSES[pose] ?? { ...ground, speed: 0 };
const gunUp = params.has('gun');
if (gunUp || params.has('rack')) await loadGuns();
if (gunUp) for (const rig of rigs) rig.holdItem(createGun(params.get('gun') || 'rifle'));
if (params.has('rack')) {
  // Every gun from its left side, and its flash with &flash.
  for (const rig of rigs) rig.object.visible = false;
  scene.background = new Color(0x9aa4ad);
  WEAPON_IDS.forEach((id, i) => {
    const gun = createGun(id);
    if (!gun) return;
    gun.rotation.y = -Math.PI / 2;
    gun.position.set(0.12 - (i % 2) * 0.1, 1.95 - i * 0.29, 0);
    const flash = gun.getObjectByName(FLASH_NAME);
    if (flash) flash.visible = params.has('flash');
    scene.add(gun);
  });
  camera.position.set(0, 1.4, -2.9);
  camera.lookAt(0, 1.4, 0);
}
if (pose === 'ride') {
  const cars = await loadCarAssets();
  for (const rig of rigs) {
    // As RemoteVehicles.riders seats them: a little behind the middle of the bike, feet off the road.
    const bike = cars.create('Motorbike').object;
    bike.position.set(0, -SEAT_HEIGHT, -DRIVER_BACK);
    rig.object.add(bike);
    rig.object.position.y = SEAT_HEIGHT;
    rig.ride?.(params.has('behind') ? ON_THE_DRIVER : ON_THE_BAR);
  }
}
if (pose === 'step') {
  // One foot on a kerb, one in the gutter; each looks another way.
  rigs.forEach((rig, i) => {
    const { x } = rig.object.position;
    const kerb = new Mesh(
      new BoxGeometry(0.6, 0.15, 1.3),
      new MeshBasicMaterial({ color: 0x8a8a86 }),
    );
    kerb.position.set(x - 0.3, 0.075, 0);
    scene.add(kerb);
    rig.object.position.y = 0.15;
    rig.standOn?.({ floorAt: (at) => (at < x ? 0.15 : 0) });
    rig.setGaze?.((i - 3) * 0.4);
  });
}
/** Each falls another way: shot from in front, behind and the side, in the head, on the run, by a car. */
const SHOVES = [
  ['chest', 0, 4.2, 0],
  ['chest', 0, -4.2, 0],
  ['chest', 4.2, 0, 0],
  ['head', 1, 3.4, 0],
  ['chest', 0.5, 1, 6],
  ['pelvis', 1, 7, 0],
] as const;
function shove(rig: CharacterRig, i: number): void {
  const [to, x, z, run] = SHOVES[i % SHOVES.length] as (typeof SHOVES)[number];
  rig.letGo?.({ floorAt: () => 0 }, new Vector3(0, 0, -run), {
    to,
    velocity: new Vector3(x, 0, z),
  });
}
if (pose === 'fall' && !params.has('at')) setTimeout(() => rigs.forEach(shove), 1500);
if (pose === 'dead') for (const rig of rigs) rig.collapse?.();
if (pose === 'punch' && !params.has('at'))
  setInterval(() => rigs.forEach((rig) => rig.punch?.()), 600);
// &at=<seconds> freezes that long after the move began, to inspect one moment of it.
const frozen = params.has('at') ? Number(params.get('at')) : undefined;
if (frozen !== undefined)
  for (const rig of rigs) {
    for (let i = 0; i < 30; i++) rig.update(still, 1 / 60);
    if (pose === 'punch') rig.punch?.();
    if (pose === 'down') rig.collapse?.(true);
    if (pose === 'fall') shove(rig, rigs.indexOf(rig));
    for (let i = 0; i < frozen * 60; i++) {
      if (gunUp) rig.raise();
      rig.update(still, 1 / 60);
    }
  }
if (strip) rigs.forEach((rig, i) => rig.update(still, (i / strip) * clipSeconds));
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = strip || frozen !== undefined ? 0 : Math.min(0.05, (now - last) / 1000); // a background tab draws rarely
  last = now;
  for (const rig of rigs) {
    if (gunUp) rig.raise();
    rig.update(still, dt);
  }
  renderer.render(scene, camera);
  document.title = 'ready';
});
