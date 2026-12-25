import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnimationMixer, Group, Object3D, Vector3, type AnimationClip } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PEOPLE, UNIFORMS } from '@heist/shared';
import { MOVES, SEAT } from '../world/crowd/moves';
import { thresholdsFor } from './animation';
import {
  STREET,
  clipsFor,
  gltfCharacterFactory,
  inUniform,
  loadCharacters,
  portraitOf,
  type CharacterAssets,
  type LawBodies,
} from './characterAssets';
import type { CharacterRig } from './CharacterRig';
import { GltfCharacter, LOD_SUFFIX } from './GltfCharacter';
import { createGun } from './GunModel';
import { ON_THE_BAR, ON_THE_DRIVER } from '../vehicles/RemoteVehicles';

interface GltfJson {
  nodes: {
    name: string;
    children?: number[];
    translation?: [number, number, number];
    rotation?: [number, number, number, number];
    scale?: [number, number, number];
    skin?: number;
  }[];
  scenes: { nodes: number[] }[];
}

const bytes = (file: string) => readFileSync(join(__dirname, '../../public/characters/', file));
const jsonOf = (file: string): GltfJson => {
  const glb = bytes(file);
  return JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as GltfJson;
};

/** The shipped body's skeleton without its meshes: textures cannot be decoded here. */
function skeleton(json: GltfJson): Group {
  const root = new Group();
  const build = (index: number): Object3D => {
    const node = json.nodes[index];
    const o = new Object3D();
    if (!node) return o;
    o.name = node.name;
    if (node.translation) o.position.fromArray(node.translation);
    if (node.rotation) o.quaternion.fromArray(node.rotation);
    if (node.scale) o.scale.fromArray(node.scale);
    for (const child of node.children ?? []) o.add(build(child));
    return o;
  };
  for (const index of json.scenes[0]?.nodes ?? []) root.add(build(index));
  return root;
}

async function clipsOf(file: string): Promise<AnimationClip[]> {
  const glb = bytes(file);
  // A buffer of this page's own kind: the loader does not recognise one made by Node.
  const data = new ArrayBuffer(glb.length);
  new Uint8Array(data).set(glb);
  return (await new GLTFLoader().parseAsync(data, '')).animations;
}

const look = { shirt: 0, trousers: 0, shoes: 0 };
const still = { speed: 0, crouching: false, onGround: true };

describe.each(PEOPLE)('the crew: %s', (who) => {
  const body = jsonOf(`dressed/${who}.glb`);
  let ours: AnimationClip[];
  let recorded: AnimationClip[];
  beforeAll(async () => {
    [ours, recorded] = await Promise.all([
      clipsOf('animations.glb'),
      clipsOf('dressed/animations.glb'),
    ]);
  });
  const person = () =>
    new GltfCharacter(
      skeleton(body),
      clipsFor(skeleton(body), [...ours, ...recorded]),
      look,
      thresholdsFor(4.2, 6.8),
    );
  const at = (c: GltfCharacter, name: string) => {
    c.object.updateMatrixWorld(true);
    return c.object.getObjectByName(name)?.getWorldPosition(new Vector3()) ?? new Vector3(NaN);
  };
  const settle = (c: GltfCharacter, motion = still, seconds = 1) => {
    for (let t = 0; t < seconds; t += 1 / 60) c.update(motion, 1 / 60);
  };

  it('has every bone the clips move but the toe tips, and a light copy', () => {
    const bones = new Set(body.nodes.map((n) => n.name));
    const missing = new Set(
      [...ours, ...recorded]
        .flatMap((clip) => clip.tracks.map((t) => t.name.slice(0, t.name.lastIndexOf('.'))))
        .filter((bone) => !bones.has(bone)),
    );
    expect([...missing].filter((bone) => !bone.includes('_leaf'))).toEqual([]);
    for (const clip of clipsFor(skeleton(body), ours).values())
      expect(clip.tracks.some((t) => t.name.includes('_leaf'))).toBe(false);
    // Earned colours go on what looks like this.
    const materials = (body as unknown as { materials: { name: string; extras?: object }[] })
      .materials;
    expect(materials.find((m) => m.name === 'rocketbox_body')?.extras).toEqual({
      garment: [expect.any(Number), expect.any(Number), expect.any(Number)],
    });
    // Body and head each in a node of their own, or the game would not know the head for a far copy.
    const light = body.nodes.filter((n) => n.name.endsWith(LOD_SUFFIX));
    expect(light).toHaveLength(2);
    expect(light.every((n) => n.skin !== undefined)).toBe(true);
    const meshes = (body as unknown as { meshes: { primitives: unknown[] }[] }).meshes;
    expect(meshes.every((m) => m.primitives.length === 1)).toBe(true);
  });

  it('puts one foot on a kerb and the other in the gutter, and bends the knee for it', () => {
    const flat = person();
    settle(flat);
    const c = person();
    // The kerb runs along under the left foot (−x, facing −z); the body stands on it.
    c.standOn({ floorAt: (x) => (x < 0 ? 0.15 : 0) });
    c.object.position.y = 0.15;
    settle(c);
    expect(at(c, 'foot_l').y).toBeCloseTo(at(flat, 'foot_l').y + 0.15, 2);
    expect(at(c, 'foot_r').y).toBeCloseTo(at(flat, 'foot_r').y, 2);
    expect(at(c, 'pelvis').y).toBeCloseTo(at(flat, 'pelvis').y, 1);
  });

  it('climbs a step instead of jumping onto it, and takes a wall for no step at all', () => {
    const c = person();
    let step = 0;
    c.standOn({ floorAt: () => step });
    settle(c);
    const before = at(c, 'pelvis').y;
    step = c.object.position.y = 0.3;
    c.update(still, 1 / 60);
    expect(at(c, 'pelvis').y - before).toBeLessThan(0.06);
    settle(c);
    expect(at(c, 'pelvis').y - before).toBeCloseTo(0.3, 2);
    step = 2;
    settle(c);
    expect(at(c, 'pelvis').y - before).toBeCloseTo(0.3, 2);
  });

  it('lies the feet along a slope', () => {
    const c = person();
    c.standOn({ floorAt: (_x, _y, z) => -z * 0.3 });
    settle(c);
    const flat = person();
    settle(flat);
    const rise = (who: GltfCharacter) => at(who, 'ball_l').y - at(who, 'foot_l').y;
    expect(rise(c) - rise(flat)).toBeGreaterThan(0.02);
  });

  it('turns the head to where they look, but not right round, and not the body', () => {
    const c = person();
    settle(c);
    const facing = () => {
      c.object.updateMatrixWorld(true);
      const head = c.object.getObjectByName('Head') as Object3D;
      const ahead = new Vector3(0, 0, 1).transformDirection(head.matrixWorld);
      return Math.atan2(-ahead.x, -ahead.z);
    };
    const rest = facing();
    const chest = at(c, 'hand_l');
    c.setGaze(0.8);
    settle(c);
    expect(facing() - rest).toBeCloseTo(0.8, 1);
    expect(at(c, 'hand_l').distanceTo(chest)).toBeLessThan(0.05);
    c.setGaze(-1.6);
    settle(c);
    expect(facing() - rest).toBeCloseTo(-1.15, 1);
    c.setGaze(Math.PI);
    settle(c);
    expect(facing() - rest).toBeCloseTo(0, 1);
  });

  it('stands on the ground, upright, whichever set the clip is from', () => {
    const c = person();
    settle(c);
    for (const foot of ['foot_l', 'foot_r']) {
      expect(at(c, foot).y).toBeGreaterThan(0.05);
      expect(at(c, foot).y).toBeLessThan(0.16);
    }
    expect(at(c, 'Head').y).toBeGreaterThan(1.4);
    settle(c, { ...still, crouching: true });
    expect(Math.min(at(c, 'foot_l').y, at(c, 'foot_r').y)).toBeLessThan(0.2);
    expect(at(c, 'Head').y).toBeLessThan(1.3);
  });

  it('holds a long gun with both hands, up and down', () => {
    const c = person();
    const gun = createGun('rifle') as Group;
    c.holdItem(gun);
    for (const pitch of [0, 0.6, -0.6]) {
      c.setAimPitch(pitch);
      for (let i = 0; i < 60; i++) {
        c.raise();
        c.update(still, 1 / 60);
      }
      c.object.updateMatrixWorld(true);
      const [left, right] = ['hand_l', 'hand_r'].map((h) => gun.worldToLocal(at(c, h)));
      expect(right?.length()).toBeLessThan(0.02);
      // Under the barrel, well in front of the grip.
      expect(left?.distanceTo(new Vector3(-0.035, -0.06, -0.2))).toBeLessThan(0.02);
    }
  });

  it('lets go of the gun once it is on the back again', () => {
    const c = person();
    const resting = person();
    c.holdItem(createGun('rifle'));
    c.fired();
    settle(c, still, 6);
    settle(resting, still, 6);
    expect(at(c, 'hand_l').y).toBeLessThan(1.1);
    expect(at(c, 'hand_l').distanceTo(at(resting, 'hand_l'))).toBeLessThan(0.1);
  });

  it('rides a motorbike with both hands on the bar, and stands up from it', () => {
    const c = person();
    c.ride(ON_THE_BAR);
    settle(c, { ...still, crouching: true });
    expect(at(c, 'pelvis').y).toBeLessThan(0.7);
    const { x, y, z } = ON_THE_BAR;
    expect(at(c, 'hand_r').distanceTo(new Vector3(x, y, z))).toBeLessThan(0.01);
    expect(at(c, 'hand_l').distanceTo(new Vector3(-x, y, z))).toBeLessThan(0.01);
    const eyes = c.object.getObjectByName('Head')?.getWorldDirection(new Vector3());
    expect(eyes?.z).toBeLessThan(-0.9); // on the road, however low the back
    // The same after a minute: nothing laid over the clip may add up.
    const head = at(c, 'Head');
    settle(c, { ...still, crouching: true }, 5);
    expect(at(c, 'Head').distanceTo(head)).toBeLessThan(0.03);
    c.ride(undefined);
    settle(c);
    expect(at(c, 'pelvis').y).toBeGreaterThan(0.8);
    expect(Math.abs(at(c, 'pelvis').z)).toBeLessThan(0.1);
  });

  it('holds the waist in front as a passenger, and takes a hand off only for a gun', () => {
    const c = person();
    c.ride(ON_THE_DRIVER);
    c.holdItem(createGun('pistol'));
    settle(c, { ...still, crouching: true });
    const { x, y, z } = ON_THE_DRIVER;
    expect(at(c, 'hand_r').distanceTo(new Vector3(x, y, z))).toBeLessThan(0.01);
    c.fired();
    settle(c, { ...still, crouching: true }, 0.8);
    expect(at(c, 'hand_r').y).toBeGreaterThan(y + 0.1); // up to aim
    expect(at(c, 'hand_l').distanceTo(new Vector3(-x, y, z))).toBeLessThan(0.01);
    settle(c, { ...still, crouching: true }, 3);
    expect(at(c, 'hand_r').distanceTo(new Vector3(x, y, z))).toBeLessThan(0.01);
  });
});

describe.each(STREET)('the street: %s', (who) => {
  const body = jsonOf(`street/${who}.glb`);

  it('is a body and a head, close by and from afar, on two sheets', () => {
    const skinned = body.nodes.filter((n) => n.skin !== undefined).map((n) => n.name);
    expect(skinned).toHaveLength(4);
    expect(skinned.filter((name) => name.endsWith(LOD_SUFFIX))).toHaveLength(2);
    // Hands are one piece: a finger more is a bone more for every pose of everybody.
    expect(body.nodes.filter((n) => /^(index|thumb)_/.test(n.name))).toEqual([]);
    const { materials, images } = body as unknown as {
      materials: { name: string }[];
      images: unknown[];
    };
    // The crowd tells head from clothes by these names.
    expect(materials.map((m) => m.name).sort()).toEqual(['rocketbox_body', 'rocketbox_head']);
    expect(images).toHaveLength(2);
    expect(bytes(`street/${who}.glb`).length).toBeLessThan(600_000);
  });

  it('does every move of the crowd, and fits under the roof of a car', async () => {
    // At the wheel with the recorded seat, lowered as the crowd lowers it.
    const root = skeleton(body);
    const recorded = await Promise.all([
      clipsOf('animations.glb'),
      clipsOf('dressed/animations.glb'),
      clipsOf('street/moves.glb'),
    ]);
    const clips = clipsFor(root, recorded.flat());
    const sex = who.startsWith('f') ? 'F' : 'M';
    for (const move of Object.values(MOVES)) {
      const clip = 'own' in move ? `${move.own}_${sex}` : move.shared;
      expect(clips.get(clip)?.tracks.length, clip).toBeGreaterThan(20);
    }
    const mixer = new AnimationMixer(root);
    mixer.clipAction(clips.get(SEAT.clip) as AnimationClip).play();
    mixer.setTime(0);
    root.position.y = -SEAT.lower;
    root.updateMatrixWorld(true);
    const head = root.getObjectByName('Head')?.getWorldPosition(new Vector3());
    expect(head?.y).toBeLessThan(0.95);
  });
});

describe.each(UNIFORMS)('the law: %s', (uniform) => {
  const body = jsonOf(`dressed/law/${uniform}.glb`);

  it('has every bone the clips move but the toe tips, and a light copy of every part', async () => {
    const bones = new Set(body.nodes.map((n) => n.name));
    const clips = await Promise.all([clipsOf('animations.glb'), clipsOf('dressed/animations.glb')]);
    const missing = clips
      .flat()
      .flatMap((clip) => clip.tracks.map((t) => t.name.slice(0, t.name.lastIndexOf('.'))))
      .filter((bone) => !bones.has(bone) && !bone.includes('_leaf'));
    expect(missing).toEqual([]);
    const worn = body.nodes.filter((n) => n.skin !== undefined);
    const light = worn.filter((n) => n.name.endsWith(LOD_SUFFIX));
    expect(light.length).toBeGreaterThan(0);
    expect(worn).toHaveLength(light.length * 2);
  });
});

describe('who you are', () => {
  const bodies = PEOPLE.map((who) => Object.assign(new Group(), { name: who }));
  const assets = { bodies, people: PEOPLE, street: [], clips: new Map(), lightSkins: [] };
  const create = gltfCharacterFactory(assets);
  const whoIs = (c: CharacterRig) =>
    PEOPLE.find((who) => c.object.name === who || c.object.getObjectByName(who));

  it('is who you chose, whatever your number, and by number otherwise', () => {
    expect(PEOPLE.map((person) => whoIs(create(2, { person })))).toEqual(PEOPLE);
    expect(PEOPLE.map((_, i) => whoIs(create(i + 6)))).toEqual(PEOPLE);
  });

  it('makes no difference to the bodies of the normal game', () => {
    const { people: _, ...two } = { ...assets, bodies: bodies.slice(0, 2) };
    expect(whoIs(gltfCharacterFactory(two)(1, { person: 'blonde' }))).toBe('denim');
  });

  it('can be seen before choosing: everybody has a small portrait', () => {
    for (const who of PEOPLE) {
      const file = bytes(portraitOf(who).replace('/characters/', ''));
      expect(file.subarray(8, 12).toString('latin1')).toBe('WEBP');
      expect(file.length).toBeLessThan(8 * 1024);
    }
  });
});

describe('who wears a uniform', () => {
  it('is in their own clothes until the uniforms arrive, and students always', () => {
    const anybody = new Group();
    const plain = vi.fn(() => ({ object: anybody }) as unknown as CharacterRig);
    const downloaded: { law?: LawBodies } = {};
    const create = inUniform(plain, () => downloaded.law, new Map(), thresholdsFor(4.2, 6.8));
    expect(create(1, { uniform: 'police' }).object).toBe(anybody);
    const of = (uniform: string) => skeleton(jsonOf(`dressed/law/${uniform}.glb`));
    downloaded.law = { guard: of('guard'), police: of('police'), swat: of('swat') };
    expect(create(1, { uniform: 'police' })).toBeInstanceOf(GltfCharacter);
    expect(create(1).object).toBe(anybody);
  });
});

describe('who the city is drawn with', () => {
  const some = (name: string) => ({
    street: [],
    bodies: [],
    clips: new Map(),
    lightSkins: [],
    name,
  });
  const people: CharacterAssets = some('people');
  const plain: CharacterAssets = some('plain');
  const broken = () => Promise.reject(new Error('blocked'));
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => undefined));
  afterEach(() => vi.restoreAllMocks());

  it('is people in real clothes, and the plain figures are not downloaded as well', async () => {
    const load = { people: () => Promise.resolve(people), plain: vi.fn(broken) };
    expect(await loadCharacters(false, load)).toBe(people);
    expect(load.plain).not.toHaveBeenCalled();
  });

  it('is the plain figures when asked for, without downloading the people', async () => {
    const load = { people: vi.fn(broken), plain: () => Promise.resolve(plain) };
    expect(await loadCharacters(true, load)).toBe(plain);
    expect(load.people).not.toHaveBeenCalled();
  });

  it('is the plain figures when the people cannot be loaded, and nobody when those cannot', async () => {
    const load = { people: broken, plain: () => Promise.resolve(plain) };
    expect(await loadCharacters(false, load)).toBe(plain);
    expect(await loadCharacters(false, { people: broken, plain: broken })).toBeUndefined();
  });
});
