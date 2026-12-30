import {
  DataUtils,
  Frustum,
  Matrix4,
  PerspectiveCamera,
  Vector3,
  type InstancedBufferGeometry,
  type Mesh,
} from 'three';
import { describe, expect, it } from 'vitest';
import { mapById, type CityLayout } from '@heist/shared';
import { BEYOND, landHeight } from '../outskirts/terrain';
import { Grass, growthMap, TUFTS } from './Grass';

const city = mapById('city')?.city as CityLayout;
const o = city.outskirts;
if (!o) throw new Error('no country');

describe('Grass', () => {
  const SIZE = 512;
  const map = growthMap(city, o, SIZE);
  const far = o.halfSize + BEYOND;
  const at = (x: number, z: number) => {
    const dot = (v: number) => Math.min(SIZE - 1, Math.floor(((v + far) / (2 * far)) * SIZE));
    const i = (dot(z) * SIZE + dot(x)) * 2;
    return {
      high: DataUtils.fromHalfFloat(map[i] ?? 0),
      grows: DataUtils.fromHalfFloat(map[i + 1] ?? 0),
    };
  };

  it('grows on the hills, not in the city, on the highway or on the beach', () => {
    expect(at(0, 0).grows).toBe(0);
    expect(at(0, o.waterZ - 5).grows).toBe(0);
    expect(at(0, o.waterZ + 40).grows).toBe(0);
    expect(at(-o.halfSize + 5, 0).grows).toBe(1);
    let grown = 0;
    for (let i = 1; i < map.length; i += 2) if (map[i]) grown++;
    expect(grown / (SIZE * SIZE)).toBeGreaterThan(0.2);
  });

  it('knows how high the hills are, to a hand', () => {
    for (const [x, z] of [
      [-250, -100],
      [240, -200],
      [30, -270],
    ] as const)
      expect(Math.abs(at(x, z).high - landHeight(o, x, z))).toBeLessThan(0.6);
  });

  const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 800);
  const lookFrom = (x: number, z: number, toX: number, toZ: number) => {
    camera.position.set(x, landHeight(o, x, z) + 1.7, z);
    camera.lookAt(toX, camera.position.y, toZ);
    camera.updateMatrixWorld();
  };
  const patches = (grass: Grass) => grass.root.children as Mesh<InstancedBufferGeometry>[];

  it('has every tuft once, and none in the middle of the city', () => {
    const grass = new Grass(city, o);
    const count = patches(grass).reduce((n, p) => n + p.geometry.instanceCount, 0);
    expect(count).toBe(TUFTS);
    lookFrom(0, 0, 1, 0);
    grass.update(camera);
    expect(grass.root.visible).toBe(false);
    lookFrom(-230, 0, -231, 0);
    grass.update(camera);
    expect(grass.root.visible).toBe(true);
  });

  it('draws every tuft in view, wherever you stand, and leaves out at least half', () => {
    const grass = new Grass(city, o);
    const root = new Vector3();
    const view = new Frustum();
    let drawn = 0;
    const eyes = [
      [-230, 0],
      [-243.7, 61.3],
      [-256.2, -88.8],
      [231.9, -212.4],
    ] as const;
    for (const [n, [x, z]] of [...eyes, ...eyes].entries()) {
      const way = n * 0.8;
      lookFrom(x, z, x + Math.cos(way), z + Math.sin(way));
      grass.update(camera);
      view.setFromProjectionMatrix(
        new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      );
      for (const patch of patches(grass)) {
        if (patch.visible) {
          drawn += patch.geometry.instanceCount;
          continue;
        }
        const seeds = patch.geometry.getAttribute('aSeed');
        for (let i = 0; i < seeds.count; i++) {
          // As the shader places it.
          const place = (seed: number, eye: number) => {
            const s = seed - eye / 50;
            return (s - Math.floor(s) - 0.5) * 50 + eye;
          };
          const [tx, tz] = [place(seeds.getX(i), x), place(seeds.getY(i), z)];
          if (Math.hypot(tx - x, tz - z) > 24.5) continue;
          expect(view.containsPoint(root.set(tx, landHeight(o, tx, tz), tz))).toBe(false);
        }
      }
    }
    expect(drawn / (eyes.length * 2 * TUFTS)).toBeLessThan(0.5);
  });
});
