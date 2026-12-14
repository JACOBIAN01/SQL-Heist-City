import { describe, expect, it } from 'vitest';
import {
  AnimationClip,
  Bone,
  BufferAttribute,
  BufferGeometry,
  DataUtils,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  PlaneGeometry,
  QuaternionKeyframeTrack,
  Scene,
  Skeleton,
  SkinnedMesh,
  Texture,
} from 'three';
import { DEFAULT_ATMOSPHERE_SETTINGS, mapById, type CityLayout } from '@heist/shared';
import { SEAT, bakePedestrian } from './bakePedestrian';
import { CrowdModel } from './CrowdModel';
import { CrowdRenderer } from './CrowdRenderer';
import type { Figure } from './PedestrianMesh';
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
    const map = new Texture();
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
  x: 0,
  y: 0,
  z: 0,
  heading: 0,
  move: 'walk',
  time: 0,
  shirt: 0xc0392b,
  seed: 1,
  ...over,
});

describe('people in real clothes', () => {
  it('keep their textures, and only whole tops and trousers take a dye', () => {
    const baked = bakePedestrian(dressed(), new Map());
    expect(baked.paint).toBeInstanceOf(RealClothes);
    const { top, asIs, legs, head } = DRESSED;
    expect([...(baked.geometry.getAttribute('region').array as Float32Array)]).toEqual(
      [top, legs, asIs, asIs, asIs, head].flatMap((region) => [region, region, region, region]),
    );
    expect(baked.geometry.getAttribute('uv').getX(0)).toBe(0.25);
  });

  it('wear the colour of the plain figure they are from afar, and differ in the rest', () => {
    const paint = bakePedestrian(dressed(), new Map()).paint;
    expect(paint.colours(figure({ shirt: 0x123456 }))[0]).toBe(0x123456);
    const trousers = new Set([1, 2, 3, 4, 5].map((seed) => paint.colours(figure({ seed }))[1]));
    expect(trousers.size).toBeGreaterThan(2);
  });

  it('sit at the wheel with their legs inside the car', () => {
    const clips = new Map([[SEAT.clip, new AnimationClip(SEAT.clip, 0, [])]]);
    const { poses, moves } = bakePedestrian(dressed(), clips);
    const { width, data } = poses.image;
    const height = (move: 'sit' | 'idle') =>
      DataUtils.fromHalfFloat((data as Uint16Array)[moves[move].start * 2 * width * 4 + 1] ?? NaN);
    expect(height('sit')).toBeCloseTo(SEAT.floor, 2); // would be 0.42 m below the road
    expect(height('idle')).toBe(0);
    expect(moves.sit.seconds).toBeGreaterThan(0);
  });

  it('keep to the uniform when they have one', () => {
    const region = bakePedestrian(dressed(), new Map(), true).geometry.getAttribute('region');
    expect(new Set(region.array as Float32Array)).toEqual(new Set([DRESSED.asIs, DRESSED.head]));
  });

  it('say so when a texture is missing, instead of walking about black', () => {
    const body = dressed();
    body.remove(body.children.at(-1) as SkinnedMesh);
    expect(() => bakePedestrian(body, new Map())).toThrow(/texture/);
  });

  it('never share a compiled shader with painted bodies', () => {
    const { template, clips } = body();
    const painted = bakePedestrian(template, clips).paint;
    expect(painted).toBeInstanceOf(PaintedBody);
    expect(painted.key).not.toBe(bakePedestrian(dressed(), new Map()).paint.key);
  });
});

describe('bakePedestrian', () => {
  it('writes every pose of every vertex, positions and normals', () => {
    const { template, clips } = body();
    const baked = bakePedestrian(template, clips);
    const { start, count } = baked.moves.walk;
    expect(baked.poses.image.width).toBe(4);
    const data = baked.poses.image.data as Uint16Array;
    const at = (frame: number, row: number) => {
      const o = (frame * 2 + row) * 4 * 4;
      return [...data.slice(o, o + 3)];
    };
    expect(at(start, 0)).not.toEqual(at(start + count / 2, 0));
    expect(at(start, 1)).toEqual(at(start + count / 2, 1)); // turning about z leaves z-normals alone
    expect(baked.geometry.getAttribute('region').getX(0)).toBe(1);
  });
});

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
    renderer.setBodies([bakePedestrian(template, clips), bakePedestrian(template, clips)]);
    renderer.update({ x: 0, z: 0 }, 0.016);
    expect(renderer.drawn.near).toBeGreaterThan(0);
    expect(renderer.drawn.near + renderer.drawn.far).toBe(all);
    // Two kinds of body and the figures far away: three draw calls for everybody.
    expect(scene.children.filter((c) => c instanceof InstancedMesh)).toHaveLength(3);
  });

  it('only places people within the draw radius', () => {
    const wide = setup();
    wide.renderer.update({ x: 0, z: 0 }, 0.016);
    const small = setup(() => ({ ...crowdSettings(), drawRadius: 20 }));
    small.renderer.update({ x: 0, z: 0 }, 0.016);
    expect(small.renderer.drawn.far).toBeLessThan(wide.renderer.drawn.far);
  });

  it('seats drivers close enough to be seen', () => {
    const { scene, renderer } = setup(() => ({ ...crowdSettings(), drawRadius: 1 }));
    const { template, clips } = body();
    renderer.setBodies([bakePedestrian(template, clips)]);
    renderer.update({ x: 0, z: 0 }, 0.016, [
      { id: 1, x: 5, z: 0, yaw: 0 },
      { id: 2, x: 200, z: 0, yaw: 0 },
    ]);
    const people = scene.children.find((c) => c.name === 'pedestrians') as InstancedMesh;
    expect(people.count).toBe(1);
  });

  it('puts an officer in a patrol car once there is one, and anybody until then', () => {
    const { scene, renderer } = setup(() => ({ ...crowdSettings(), drawRadius: 1 }));
    const { template, clips } = body();
    const counts = () => {
      renderer.update({ x: 0, z: 0 }, 0.016, [
        { id: 1, x: 5, z: 0, yaw: 0 },
        { id: 2, x: 6, z: 0, yaw: 0, officer: true },
      ]);
      return scene.children
        .filter((c) => c.name === 'pedestrians')
        .map((c) => (c as InstancedMesh).count);
    };
    renderer.setBodies([bakePedestrian(template, clips)]);
    expect(counts()).toEqual([2]);
    renderer.setOfficer(bakePedestrian(template, clips));
    expect(counts()).toEqual([1, 1]);
  });
});
