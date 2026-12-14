import { AnimationClip, SRGBColorSpace, TextureLoader, type Object3D, type Texture } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { thresholdsFor, type AnimationThresholds } from './animation';
import type { CharacterFactory } from './CharacterRig';
import { PALETTES } from './CharacterModel';
import { PEOPLE, type Person, type Uniform } from '@heist/shared';
import { GltfCharacter } from './GltfCharacter';

export interface CharacterAssets {
  /** Body templates to clone per player. */
  readonly bodies: readonly Object3D[];
  /** Who each body is, where a player can choose to be them. */
  readonly people?: readonly Person[];
  /** Body templates for passers-by and drivers; they move by the same clips. */
  readonly street: readonly Object3D[];
  readonly clips: ReadonlyMap<string, AnimationClip>;
  /** Plain figures only: a lighter skin tone for each body, swapped in for some players. */
  readonly lightSkins: readonly Texture[];
}

const SHOES = 0x1d1d20;

const BASE = '/characters/';

/** The moves everybody shares. */
const loadMoves = async (gltf: GLTFLoader): Promise<readonly AnimationClip[]> =>
  (await gltf.loadAsync(`${BASE}animations.glb`)).animations;

/** A small picture of somebody you can be. */
export const portraitOf = (person: Person): string =>
  `/characters/dressed/portraits/${person}.webp`;

/** The people of the street. Nobody in the crew looks like them, so a stranger is a stranger. */
export const STREET = ['checked', 'purple', 'windbreaker', 'green'] as const;

/**
 * Everybody in the city: people in real clothes (Microsoft Rocketbox, MIT), with recorded walks and
 * runs and arms posed for a rifle. They are built on the skeleton of the shared moves
 * (tools/characters), so every clip their own file does not replace still plays on them.
 */
export async function loadPeople(): Promise<CharacterAssets> {
  const gltf = new GLTFLoader();
  const people = async (files: readonly string[]) =>
    (await Promise.all(files.map((file) => gltf.loadAsync(`${BASE}dressed/${file}.glb`)))).map(
      (person) => person.scene,
    );
  const [moves, recorded, bodies, street] = await Promise.all([
    loadMoves(gltf),
    gltf.loadAsync(`${BASE}dressed/animations.glb`),
    people(PEOPLE),
    people(STREET),
  ]);
  const [first] = bodies;
  if (!first) throw new Error('the crew did not load');
  return {
    bodies,
    people: PEOPLE,
    street,
    // Everybody has the same bones.
    clips: clipsFor(first, [...moves, ...recorded.animations]),
    lightSkins: [],
  };
}

/** The plain man and woman the game had before: a much smaller download, and no uniforms to follow. */
export async function loadPlainFigures(): Promise<CharacterAssets> {
  const gltf = new GLTFLoader();
  const textures = new TextureLoader();
  const skin = async (file: string): Promise<Texture> => {
    const texture = await textures.loadAsync(BASE + file);
    texture.flipY = false; // glTF UV convention
    texture.colorSpace = SRGBColorSpace;
    return texture;
  };
  const [male, female, moves, maleSkin, femaleSkin] = await Promise.all([
    gltf.loadAsync(`${BASE}male.glb`),
    gltf.loadAsync(`${BASE}female.glb`),
    loadMoves(gltf),
    skin('skin_male_light.webp'),
    skin('skin_female_light.webp'),
  ]);
  return {
    bodies: [male.scene, female.scene],
    street: [male.scene, female.scene],
    clips: new Map(moves.map((clip) => [clip.name, clip])),
    lightSkins: [maleSkin, femaleSkin],
  };
}

/**
 * Who the city is drawn with: the people, the plain figures if those cannot be loaded (or if asked
 * for), and nobody if those cannot either. Only one kind is downloaded when all goes well.
 */
export async function loadCharacters(
  plain: boolean,
  load = { people: loadPeople, plain: loadPlainFigures },
): Promise<CharacterAssets | undefined> {
  if (!plain) {
    try {
      return await load.people();
    } catch (error) {
      console.warn('people unavailable, using the plain figures', error);
    }
  }
  try {
    return await load.plain();
  } catch (error) {
    console.warn('character models unavailable, using placeholders', error);
    return undefined;
  }
}

/**
 * The clips by name, a later one replacing an earlier, without the tracks for bones this body lacks
 * (toe tips, which nothing hangs on): three.js warns about each of those for every player.
 */
export function clipsFor(
  body: Object3D,
  clips: readonly AnimationClip[],
): ReadonlyMap<string, AnimationClip> {
  const bones = new Set<string>();
  body.traverse((node) => bones.add(node.name));
  return new Map(
    clips.map((clip) => {
      const known = clip.tracks.filter((t) => bones.has(t.name.slice(0, t.name.lastIndexOf('.'))));
      return [clip.name, new AnimationClip(clip.name, clip.duration, known)];
    }),
  );
}

/**
 * Pattern: Factory — Why: callers ask for "a character for player N" and get
 * a differently dressed human without knowing about files, clones or palettes.
 */
export function gltfCharacterFactory(
  assets: CharacterAssets,
  thresholds: AnimationThresholds = thresholdsFor(4.2, 6.8),
): CharacterFactory {
  return (seed, wish) => {
    const index = Math.abs(Math.trunc(seed));
    // Nobody chosen: by player number, so a squad of five is five different people.
    const chosen = wish?.person ? (assets.people?.indexOf(wish.person) ?? -1) : -1;
    const body = chosen >= 0 ? chosen : index % assets.bodies.length;
    const palette = PALETTES[index % PALETTES.length] ?? PALETTES[0];
    const lighter = Math.floor(index / assets.bodies.length) % 2 === 1;
    const template = assets.bodies[body];
    if (!template || !palette) throw new Error('character assets are empty');
    const light = assets.lightSkins[body];
    return new GltfCharacter(
      template,
      assets.clips,
      {
        shirt: palette.shirt,
        trousers: palette.trousers,
        shoes: SHOES,
        ...(lighter && light ? { skin: light } : {}),
      },
      thresholds,
    );
  };
}

/** Guards and officers in their own clothes, by uniform. */
export type LawBodies = Readonly<Record<Uniform, Object3D>>;

/**
 * Guards, officers and SWAT. Fetched once play has started (so it costs the first load nothing); until
 * then, and if it fails, guards and officers look like anybody.
 */
export async function loadLaw(baseUrl = '/characters/dressed/law/'): Promise<LawBodies> {
  const gltf = new GLTFLoader();
  const body = async (uniform: Uniform) => (await gltf.loadAsync(`${baseUrl}${uniform}.glb`)).scene;
  const [guard, police, swat] = await Promise.all([body('guard'), body('police'), body('swat')]);
  return { guard, police, swat };
}

/**
 * Pattern: Decorator — Why: who wears a uniform, and that its body may arrive late, is settled here;
 * the factory for everybody else and those who ask for bodies know nothing of it.
 */
export function inUniform(
  plain: CharacterFactory,
  law: () => LawBodies | undefined,
  clips: CharacterAssets['clips'],
  thresholds: AnimationThresholds,
): CharacterFactory {
  return (seed, wish) => {
    const body = wish?.uniform && law()?.[wish.uniform];
    if (!body) return plain(seed, wish);
    return new GltfCharacter(body, clips, { shirt: 0, trousers: 0, shoes: SHOES }, thresholds);
  };
}
