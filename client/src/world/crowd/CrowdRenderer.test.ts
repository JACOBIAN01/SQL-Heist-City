import { describe, expect, it } from 'vitest';
import {
  AnimationClip,
  Bone,
  BufferAttribute,
  Group,
  InstancedMesh,
  PlaneGeometry,
  QuaternionKeyframeTrack,
  Scene,
  Skeleton,
  SkinnedMesh,
} from 'three';
import { DEFAULT_ATMOSPHERE_SETTINGS, mapById, type CityLayout } from '@heist/shared';
import { bakePedestrian } from './bakePedestrian';
import { CrowdModel } from './CrowdModel';
import { CrowdRenderer } from './CrowdRenderer';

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
});
