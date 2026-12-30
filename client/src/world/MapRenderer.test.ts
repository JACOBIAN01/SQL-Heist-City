import { Vector3, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { HEIST_MAP, mapById } from '@heist/shared';
import { buildMapObject, hideKitCovered, setClosedDoors } from './MapRenderer';

describe('vault doors in the map object', () => {
  const root = buildMapObject(HEIST_MAP);
  const door = () => root.getObjectByName('door-bank-1:vault:door');

  it('has a mesh per door, and the pads of each kind of anchor in one', () => {
    expect(door()).toBeDefined();
    const anchors = HEIST_MAP.anchors ?? [];
    const pads = root.children.filter((c) => c.name.startsWith('anchors-')) as Mesh[];
    expect(pads).toHaveLength(new Set(anchors.map((a) => a.kind)).size);
    const corners = pads.reduce((n, p) => n + (p.geometry.index?.count ?? 0), 0);
    expect(corners).toBe(anchors.length * 96 * 3);
    // Where the anchor is, not all in the middle of the map.
    const lift = anchors.find((a) => a.kind === 'elevator') ?? anchors[0];
    const mesh = pads.find((p) => p.name === `anchors-${lift?.kind}`);
    mesh?.geometry.computeBoundingBox();
    expect(
      mesh?.geometry.boundingBox?.containsPoint(
        new Vector3(lift?.x, (lift?.y ?? 0) + 0.03, lift?.z),
      ),
    ).toBe(true);
  });

  it('shows closed doors and hides open ones', () => {
    setClosedDoors(root, new Set());
    expect(door()?.visible).toBe(false);
    setClosedDoors(root, new Set(['bank-1:vault:door']));
    expect(door()?.visible).toBe(true);
  });
});

describe('city boxes under the kit', () => {
  it('hides shells, kerbs, the city wall and the plain ground once the kit draws them, keeping bank walls', () => {
    const city = mapById('city~outskirts=0');
    if (!city) throw new Error('no city');
    const root = buildMapObject(city);
    hideKitCovered(root);
    for (const name of ['map-ground', 'map-shell', 'map-kerb', 'map-wall'])
      expect(root.getObjectByName(name)?.visible).toBe(false);
    expect(root.getObjectByName('map-building')?.visible).toBe(true);
    expect(root.getObjectByName('door-bank-1:vault:door')?.visible).toBe(true);
  });
});
