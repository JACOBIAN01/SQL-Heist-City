import { isTree } from '../street/planStreet';
import { describe, expect, it } from 'vitest';
import { InstancedMesh, Mesh, Raycaster, Vector3 } from 'three';
import { groundAt, mapById, type GameMap } from '@heist/shared';
import { onTheWay } from './onTheWay';
import { Outskirts } from './Outskirts';
import { planCountry } from './planCountry';
import { landHeight, surfaceAt } from './terrain';

const map = mapById('city') as GameMap;
const city = map.city;
const o = city?.outskirts;
if (!city || !o) throw new Error('the city has no outskirts');

describe('the country round the city (47)', () => {
  it('is drawn where the ground is that people drive on', () => {
    for (let x = -295; x <= 295; x += 10)
      for (let z = -295; z < o.waterZ; z += 10) {
        if (o.ground.ramps.some((r) => onTheWay(r, x, z))) continue;
        expect(landHeight(o, x, z)).toBeCloseTo(groundAt(map, x, z), 6);
      }
  });

  it('keeps the mesh itself close to the ground, and facing up', () => {
    const { root } = new Outskirts(city, o);
    root.updateMatrixWorld(true);
    const land = root.children.filter((c) => c.name === 'land');
    const down = new Vector3(0, -1, 0);
    for (const [x, z] of [
      [-40, -250],
      [250, 33],
      [-270, -270],
      [200, -204],
      [61, 235],
    ] as const) {
      // A one-sided material: a triangle that faced down would not be hit.
      const hit = new Raycaster(new Vector3(x, 60, z), down).intersectObjects(land)[0];
      expect(hit?.point.y ?? -99).toBeCloseTo(groundAt(map, x, z), 0);
    }
  });

  it('draws ramps where and as high as the ones cars climb', () => {
    const { root } = new Outskirts(city, o);
    root.updateMatrixWorld(true);
    const ramps = root.children.filter((c) => c.name === 'ramps');
    for (const r of o.ground.ramps) {
      const x = (r.rect.minX + r.rect.maxX) / 2 + r.dirX * 3 + r.dirZ * 2.4;
      const z = (r.rect.minZ + r.rect.maxZ) / 2 + r.dirZ * 3 + r.dirX * 2.4;
      const hit = new Raycaster(new Vector3(x, 60, z), new Vector3(0, -1, 0)).intersectObjects(
        ramps,
      )[0];
      expect(hit?.point.y ?? -99, r.id).toBeCloseTo(groundAt(map, x, z), 1);
    }
  });

  it('costs few draw calls and triangles', () => {
    const { root } = new Outskirts(city, o);
    let triangles = 0;
    root.traverse((c) => {
      if (!(c instanceof Mesh)) return;
      const n = (c.geometry.index ?? c.geometry.getAttribute('position')).count / 3;
      triangles += n * (c instanceof InstancedMesh ? c.count : 1);
    });
    expect(root.children.length).toBeLessThan(13);
    expect(triangles).toBeLessThan(130_000);
  });

  it('plants nothing on a road, a ramp or where a jump comes down', () => {
    const props = planCountry(city);
    expect(props.filter((p) => isTree(p.kind)).length).toBeGreaterThan(100);
    for (const p of props) {
      expect(surfaceAt(city, o, p.x, p.z), p.kind).not.toBe('asphalt');
      if (p.kind !== 'bench') expect(o.ground.ramps.some((r) => onTheWay(r, p.x, p.z))).toBe(false);
    }
    expect(planCountry(city)).toEqual(props);
  });
});
