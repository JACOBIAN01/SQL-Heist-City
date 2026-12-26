import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { InstancedMesh } from 'three';
import { Matrix4, OrthographicCamera, Scene, Vector3 } from 'three';
import { mapById, type CityLayout } from '@heist/shared';
import { isTree, planStreet } from './planStreet';
import type { LightGrid, StreetLight } from '../../render/LightGrid';
import { StreetProps } from './StreetProps';

const city = mapById('city')?.city as CityLayout;
const lamp = planStreet(city).props.find((p) => p.kind === 'lamp') as { x: number; z: number };
const car = { x: lamp.x, z: lamp.z + 1, yaw: 0, length: 4.2, width: 1.8 };

beforeAll(() => {
  // The signs paint their names on a canvas; here only that something was drawn on matters.
  if (typeof document === 'undefined')
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
});

describe('StreetProps', () => {
  const setup = () => {
    const scene = new Scene();
    const props = new StreetProps(scene, city);
    const knocked: string[] = [];
    props.onKnock = (_x, _z, kind) => knocked.push(kind);
    props.update(lamp, 0.016, []);
    const lamps = scene.children.find((c) => c.name === 'street-lamp') as InstancedMesh;
    /** How upright the lamp in question is: 1 standing, 0 flat. */
    const upright = (): number => {
      const m = new Matrix4();
      for (let i = 0; i < lamps.count; i++) {
        lamps.getMatrixAt(i, m);
        const at = new Vector3().setFromMatrixPosition(m);
        if (Math.hypot(at.x - lamp.x, at.z - lamp.z) < 0.01)
          return new Vector3(0, 1, 0).transformDirection(m).y;
      }
      throw new Error('lamp not drawn');
    };
    const wait = (seconds: number, viewer = lamp) => {
      for (let t = 0; t < seconds; t += 0.1) props.update(viewer, 0.1, []);
    };
    return { scene, props, knocked, upright, wait };
  };

  it('draws what is near with one mesh per kind', () => {
    const { scene } = setup();
    expect(scene.children.filter((c) => c.visible).length).toBeLessThan(34);
    // Lamps are seen from far away: at night a street is a row of lights.
    const near = scene.children.filter(
      (c) => !/lamp|signal|pine|palm|bush|maple|plane/.test(c.name),
    ) as InstancedMesh[];
    const drawn = near.reduce((n, c) => n + c.count, 0);
    expect(drawn).toBeGreaterThan(20);
    expect(drawn).toBeLessThan(
      planStreet(city).props.filter((p) => !/lamp|signal/.test(p.kind) && !isTree(p.kind)).length,
    );
  });

  const drawnIn = (scene: Scene) =>
    scene.children.reduce((n, c) => n + ((c as InstancedMesh).count ?? 0), 0);

  it('leaves out what is far behind you, and shows it when you turn round', () => {
    const { scene, props } = setup();
    const placesOf = () => {
      const lamps = scene.children.filter((c) => /^street-lamp(-1)?$/.test(c.name));
      const m = new Matrix4();
      return (lamps as InstancedMesh[]).flatMap((mesh) =>
        Array.from({ length: mesh.count }, (_, i) => {
          mesh.getMatrixAt(i, m);
          return { x: m.elements[12] - lamp.x, z: m.elements[14] - lamp.z };
        }),
      );
    };
    const all = drawnIn(scene);
    const everywhere = placesOf();
    const look = (z: number) => props.update({ ...lamp, ahead: { x: 0, z } }, 0.016, []);
    look(1);
    expect(drawnIn(scene)).toBeLessThan(all);
    const north = placesOf();
    // All of those ahead, in a wide view, and all of those near.
    const needed = everywhere.filter(({ x, z }) => {
      const away = Math.hypot(x, z);
      return away < 60 || z / away > Math.cos((65 * Math.PI) / 180);
    });
    for (const p of needed) expect(north).toContainEqual(p);
    look(-1);
    expect(placesOf()).not.toEqual(north);
    props.update(lamp, 0.016, []);
    expect(drawnIn(scene)).toBe(all);
  });

  it('draws only those into a shadow map that can throw a shadow into it', () => {
    const { scene } = setup();
    const lamps = scene.children.find((c) => c.name === 'street-lamp') as InstancedMesh;
    const all = lamps.count;
    /** How many are drawn into a map of this radius (m), with the sun this steep (1 = overhead). */
    const drawn = (radius: number, steep: number) => {
      const sun = new OrthographicCamera(-radius, radius, radius, -radius);
      sun.matrixWorld.elements[9] = steep;
      const args = [undefined, lamps, undefined, sun, lamps.geometry, lamps.material, null];
      lamps.onBeforeShadow(...(args as unknown as Parameters<InstancedMesh['onBeforeShadow']>));
      const count = lamps.count;
      lamps.onAfterShadow(...(args as unknown as Parameters<InstancedMesh['onAfterShadow']>));
      expect(lamps.count).toBe(all);
      return count;
    };
    expect(drawn(14, 0.9)).toBeGreaterThan(0);
    expect(drawn(14, 0.9)).toBeLessThan(all);
    expect(drawn(14, 0.4)).toBeGreaterThan(drawn(14, 0.9));
    expect(drawn(60, 0.3)).toBe(all);
  });

  it('gives every standing lamp a light at night, and none by day', () => {
    const { props } = setup();
    const lights: StreetLight[] = [];
    const grid = { add: (l: StreetLight) => lights.push(l) } as unknown as LightGrid;
    props.setNight(0, 12);
    props.shine(grid);
    expect(lights).toHaveLength(0);
    props.setNight(1, 21);
    props.shine(grid);
    const night = lights.length;
    expect(night).toBeGreaterThan(20);
    expect(lights[0]?.y).toBeGreaterThan(4);
  });

  it('goes over when a car drives into it, once, the way the car went', () => {
    const { props, knocked, upright, wait } = setup();
    expect(upright()).toBeCloseTo(1);
    props.update(lamp, 0.016, [{ ...car, vx: 0, vz: -10 }]);
    props.update(lamp, 0.016, [{ ...car, vx: 0, vz: -10 }]);
    expect(knocked.filter((k) => k === 'lamp')).toHaveLength(1);
    wait(1);
    expect(upright()).toBeLessThan(0.2);
  });

  it('stands again later, but not while somebody watches', () => {
    const { props, upright, wait } = setup();
    props.update(lamp, 0.016, [{ ...car, vx: 0, vz: -10 }]);
    wait(60);
    expect(upright()).toBeLessThan(0.2);
    wait(1, { x: lamp.x + 60, z: lamp.z });
    wait(0.2);
    expect(upright()).toBeCloseTo(1);
  });

  it('does not mind a car that is only parking', () => {
    const { props, knocked } = setup();
    props.update(lamp, 0.016, [{ ...car, vx: 0, vz: -1 }]);
    expect(knocked).toEqual([]);
  });
});
