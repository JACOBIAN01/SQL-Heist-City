import { describe, expect, it, vi } from 'vitest';
import {
  AnimationClip,
  Bone,
  BufferAttribute,
  BufferGeometry,
  DataUtils,
  Group,
  MeshStandardMaterial,
  PlaneGeometry,
  QuaternionKeyframeTrack,
  Scene,
  Skeleton,
  SkinnedMesh,
  Texture,
  Matrix4,
  Vector3,
} from 'three';
import { DEFAULT_ATMOSPHERE_SETTINGS, mapById, type CityLayout } from '@heist/shared';
import { bakeMeanwhile, bakePedestrian, type BakedPedestrian } from './bakePedestrian';
import { MOVES, sampleMoves } from './moves';
import { CrowdModel } from './CrowdModel';
import { CrowdRenderer } from './CrowdRenderer';
import { posesAt, type Figure, type PedestrianMesh } from './PedestrianMesh';
import { DRESSED } from '../../entities/clothRegions';
import { PaintedBody, RealClothes } from './pedestrianPaint';

const city = mapById('city')?.city as CityLayout;
const crowdSettings = () => DEFAULT_ATMOSPHERE_SETTINGS.crowd;

/** A body of one bone, 2 × 2 m, that turns a quarter about z in its walk. */
function body() {
  const geometry = new PlaneGeometry(2, 2);
  const n = geometry.getAttribute('position').count;
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(n * 4), 4));
  const weights = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) weights[i * 4] = 1;
  geometry.setAttribute('skinWeight', new BufferAttribute(weights, 4));
  geometry.setAttribute('_region', new BufferAttribute(new Float32Array(n).fill(1), 1));
  const bone = new Bone();
  bone.name = 'root';
  const mesh = new SkinnedMesh(geometry);
  mesh.add(bone);
  mesh.bind(new Skeleton([bone]));
  const q = Math.SQRT1_2;
  const walk = new AnimationClip('Walk_Loop', 1, [
    new QuaternionKeyframeTrack(
      'root.quaternion',
      [0, 0.5, 1],
      [0, 0, 0, 1, 0, 0, q, q, 0, 0, 0, 1],
    ),
  ]);
  return { template: new Group().add(mesh), clips: new Map([[walk.name, walk]]) };
}

/**
 * Somebody in their own clothes. Every piece is a square whose corners hang on the bones given:
 * the shirt and the trousers share the hips, and the cuffs of the shirt hang on the hand.
 */
function dressed() {
  const names = ['pelvis', 'spine_03', 'hand_l', 'thigh_l', 'foot_l'];
  const bones = names.map((name) => {
    const bone = new Bone();
    bone.name = name;
    return bone;
  });
  /** Face and clothes on one sheet. */
  const map = new Texture();
  const part = (kind: 'head' | 'body', pieces: readonly (readonly string[])[]) => {
    const n = pieces.length * 4;
    const geometry = new BufferGeometry();
    const joints = new Uint16Array(n * 4);
    const weights = new Float32Array(n * 4);
    pieces.flat().forEach((bone, i) => {
      joints[i * 4] = names.indexOf(bone);
      weights[i * 4] = 1;
    });
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2).fill(0.25), 2));
    geometry.setAttribute('skinIndex', new BufferAttribute(joints, 4));
    geometry.setAttribute('skinWeight', new BufferAttribute(weights, 4));
    geometry.setIndex(pieces.flatMap((_, k) => [0, 1, 2, 2, 1, 3].map((v) => k * 4 + v)));
    const mesh = new SkinnedMesh(
      geometry,
      new MeshStandardMaterial({ name: `rocketbox_${kind}`, map }),
    );
    mesh.bind(new Skeleton(bones));
    return mesh;
  };
  return new Group().add(
    ...bones,
    part('body', [
      ['spine_03', 'spine_03', 'pelvis', 'hand_l'], // shirt
      ['pelvis', 'pelvis', 'pelvis', 'thigh_l'], // trousers
      ['hand_l', 'hand_l', 'hand_l', 'spine_03'], // hand
      ['foot_l', 'foot_l', 'foot_l', 'foot_l'], // shoe
      ['pelvis', 'pelvis', 'pelvis', 'pelvis'], // belt
    ]),
    part('head', [['spine_03', 'spine_03', 'spine_03', 'spine_03']]),
  );
}

const figure = (over: Partial<Figure>): Figure => ({
  at: { x: 0, y: 0, z: 0, heading: 0 },
  before: { x: 0, y: 0, z: 0, heading: 0 },
  move: 'walk',
  time: 0,
  timeBefore: 0,
  was: 'walk',
  wasTime: 0,
  left: 0,
  shirt: 0xc0392b,
  seed: 1,
  ...over,
});

const regionsOf = (baked: BakedPedestrian) => {
  const region = baked.near.attributes.region;
  return Array.from({ length: region?.count ?? 0 }, (_, i) => region?.getX(i));
};

describe('people in real clothes', () => {
  it('keep their textures, and only whole tops and trousers take a dye', () => {
    const baked = bakePedestrian(dressed(), new Map());
    expect(baked.paint).toBeInstanceOf(RealClothes);
    const { top, asIs, legs, head } = DRESSED;
    expect(regionsOf(baked)).toEqual(
      [top, legs, asIs, asIs, asIs, head].flatMap((region) => [region, region, region, region]),
    );
    expect(baked.near.attributes.uv?.getX(0)).toBe(0.25);
  });

  it('wear the colour of the plain figure they are from afar, and differ in the rest', () => {
    const paint = bakePedestrian(dressed(), new Map()).paint;
    expect(paint.colours(figure({ shirt: 0x123456 }))[0]).toBe(0x123456);
    const trousers = new Set([1, 2, 3, 4, 5].map((seed) => paint.colours(figure({ seed }))[1]));
    expect(trousers.size).toBeGreaterThan(2);
  });

  it('keep to the uniform when they have one', () => {
    const baked = bakePedestrian(dressed(), new Map(), { uniformed: true });
    expect(new Set(regionsOf(baked))).toEqual(new Set([DRESSED.asIs, DRESSED.head]));
  });

  it('say so when a texture is missing, instead of walking about black', () => {
    const body = dressed();
    body.remove(body.children.at(-1) as SkinnedMesh);
    expect(() => bakePedestrian(body, new Map())).toThrow(/texture/);
  });

  it('are not painted the way plain bodies are', () => {
    const { template, clips } = body();
    expect(bakePedestrian(template, clips).paint).toBeInstanceOf(PaintedBody);
  });
});

describe('bakePedestrian', () => {
  it('writes every bone of every pose', () => {
    const { template, clips } = body();
    const baked = bakePedestrian(template, clips);
    const { start, count } = baked.moves.walk;
    const { width, data } = baked.poses.image;
    expect(width).toBe(3); // one bone
    const rowOf = (frame: number) => {
      const o = frame * width * 4;
      return [...(data as Uint16Array).slice(o, o + 4)].map(DataUtils.fromHalfFloat);
    };
    expect(rowOf(start)).toEqual([1, 0, 0, 0]);
    // Half-way it has turned a quarter about z: what was along x is along y now.
    const half = rowOf(start + Math.round(count / 2));
    expect(half[0]).toBeLessThan(0.2);
    expect(half[1]).toBeLessThan(-0.95);
    expect(baked.near.attributes.region?.getX(0)).toBe(1);
  });

  it('comes to the same when the work is spread over frames', async () => {
    const { template, clips } = body();
    let frames = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => frames * 1000 + tick++);
    let tick = 0;
    const slowly = await bakeMeanwhile(() => Promise.resolve(frames++), template, clips);
    clock.mockRestore();
    const atOnce = bakePedestrian(template, clips);
    expect(frames).toBeGreaterThan(3);
    expect(slowly.poses.image.data).toEqual(atOnce.poses.image.data);
    expect(slowly.near.index).toEqual(atOnce.near.index);
  });

  it('knows where the hand is in every pose, for what it holds', () => {
    const { template, clips } = body();
    const baked = bakePedestrian(template, clips);
    const at = new Vector3(1, 0, 0);
    const { start, count } = baked.moves.walk;
    at.applyMatrix4(baked.handAt(start + Math.round(count / 2), new Matrix4()));
    expect(at.y).toBeGreaterThan(0.95);
  });

  it('reads the recordings of one sex once, however many bodies move by them', () => {
    const { clips } = body();
    expect(sampleMoves(clips, 'F')).toBe(sampleMoves(clips, 'F'));
    expect(Object.keys(sampleMoves(clips, 'M').moves)).toEqual(Object.keys(MOVES));
  });
});

describe('posesAt', () => {
  const moves = {
    walk: { start: 10, count: 4, seconds: 1, loop: true },
    down: { start: 20, count: 4, seconds: 1, loop: false },
  } as unknown as BakedPedestrian['moves'];
  const at = (move: 'walk' | 'down', time: number) => {
    const out = { from: 0, to: 0, share: 0 };
    posesAt({ moves }, move, time, out);
    return out;
  };

  it('goes round in a loop and stays down after a fall', () => {
    expect(at('walk', 0.875)).toEqual({ from: 13, to: 10, share: 0.5 });
    expect(at('walk', 1)).toMatchObject({ from: 10, to: 11 });
    expect(at('down', 5)).toMatchObject({ from: 23, to: 23 });
  });
});

const countsIn = (scene: Scene) =>
  scene.children
    .filter((c) => c.name === 'pedestrians')
    .map((c) => (c.visible ? (c as PedestrianMesh['mesh']).geometry.instanceCount : 0));

describe('CrowdRenderer', () => {
  const setup = (settings = crowdSettings) => {
    const scene = new Scene();
    const model = new CrowdModel(city, crowdSettings, 'x');
    return { scene, model, renderer: new CrowdRenderer(scene, model, settings) };
  };

  it('draws box figures until the bodies arrive, then people near you', () => {
    const { scene, renderer } = setup();
    renderer.update({ x: 0, z: 0 }, 0.016);
    const all = renderer.drawn.far;
    expect(all).toBeGreaterThan(0);
    expect(renderer.drawn.near).toBe(0);
    const { template, clips } = body();
    renderer.addBody(bakePedestrian(template, clips));
    renderer.addBody(bakePedestrian(template, clips));
    renderer.update({ x: 0, z: 0 }, 0.016);
    expect(renderer.drawn.near).toBeGreaterThan(0);
    expect(renderer.drawn.near + renderer.drawn.far).toBe(all);
    // Two builds, close by and further off: four draw calls for everybody at most.
    expect(scene.children.filter((c) => c.name === 'pedestrians')).toHaveLength(4);
    expect(renderer.drawn.far).toBe(0);
  });

  it('only places people within the draw radius', () => {
    const wide = setup();
    wide.renderer.update({ x: 0, z: 0 }, 0.016);
    const small = setup(() => ({ ...crowdSettings(), drawRadius: 20 }));
    small.renderer.update({ x: 0, z: 0 }, 0.016);
    expect(small.renderer.drawn.far).toBeLessThan(wide.renderer.drawn.far);
  });

  it('leaves out those behind you, but for the few whose shadow reaches the picture', () => {
    const scene = new Scene();
    const crowd = new CrowdModel(city, crowdSettings, 'x');
    const renderer = new CrowdRenderer(scene, crowd, crowdSettings);
    const { template, clips } = body();
    renderer.addBody(bakePedestrian(template, clips));
    const here = { x: 0, z: 0 };
    const drawnFacing = (ahead?: { x: number; z: number }) => {
      renderer.update({ ...here, ...(ahead && { ahead }) }, 0.1);
      return renderer.drawn.near;
    };
    const everybody = drawnFacing();
    const [north, south] = [drawnFacing({ x: 0, z: -1 }), drawnFacing({ x: 0, z: 1 })];
    expect(north).toBeLessThan(everybody * 0.6);
    expect(south).toBeLessThan(everybody * 0.6);
    expect(north).toBeGreaterThan(5);
  });

  it('seats drivers close enough to be seen', () => {
    const { scene, renderer } = setup(() => ({ ...crowdSettings(), drawRadius: 1 }));
    const { template, clips } = body();
    renderer.addBody(bakePedestrian(template, clips));
    renderer.update({ x: 0, z: 0 }, 0.016, [
      { id: 1, x: 5, z: 0, yaw: 0 },
      { id: 2, x: 200, z: 0, yaw: 0 },
    ]);
    expect(countsIn(scene)).toEqual([1, 0]);
  });

  it('puts an officer in a patrol car once there is one, and anybody until then', () => {
    const { scene, renderer } = setup(() => ({ ...crowdSettings(), drawRadius: 1 }));
    const { template, clips } = body();
    const counts = () => {
      renderer.update({ x: 0, z: 0 }, 0.016, [
        { id: 1, x: 5, z: 0, yaw: 0 },
        { id: 2, x: 6, z: 0, yaw: 0, officer: true },
      ]);
      return countsIn(scene);
    };
    renderer.addBody(bakePedestrian(template, clips));
    expect(counts()).toEqual([2, 0]);
    renderer.setOfficer(bakePedestrian(template, clips));
    expect(counts()).toEqual([1, 0, 1, 0]);
  });
});
