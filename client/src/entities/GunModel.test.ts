import { Box3, BoxGeometry, Group, Mesh, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { WEAPON_IDS } from '@heist/shared';
import { FLASH_NAME, createGun, useScans } from './GunModel';

describe('createGun', () => {
  it('has a model for every gun in the game, named for it', () => {
    for (const id of WEAPON_IDS) expect(createGun(id)?.name).toBe(`gun-${id}`);
  });
  it('has none for an unknown id', () => expect(createGun('laser')).toBeUndefined());
  const reach = (gun: Object3D | undefined) => new Box3().setFromObject(gun as Object3D);
  it('is longer for a rifle than a pistol, and none is absurd', () => {
    const long = (id: string) => reach(createGun(id)).getSize(new Vector3()).z;
    expect(long('rifle')).toBeGreaterThan(2 * long('pistol'));
    for (const id of WEAPON_IDS) {
      expect(long(id)).toBeGreaterThan(0.18);
      expect(long(id)).toBeLessThan(2.1); // with its flash
    }
  });

  it('has a hidden muzzle flash at the front of the barrel', () => {
    for (const id of WEAPON_IDS) {
      const gun = createGun(id) as Object3D;
      const flash = gun.getObjectByName(FLASH_NAME) as Object3D;
      expect(flash.visible).toBe(false);
      flash.removeFromParent();
      expect(flash.position.z).toBeCloseTo(reach(gun).min.z, 1);
    }
  });

  it('makes the shapes of a kind once for everybody', () => {
    const mesh = () => createGun('smg')?.children[0] as Mesh;
    expect(mesh().geometry).toBe(mesh().geometry);
  });

  it('changes to the scanned gun when that has come, also in a hand', () => {
    const held = createGun('pistol') as Object3D;
    const other = createGun('smg') as Object3D;
    const scan = new Mesh(new BoxGeometry(0.02, 0.1, 0.2));
    scan.name = 'pistol';
    const before = other.children[0];
    useScans(new Group().add(scan));
    expect((held.children[0] as Mesh).geometry).toBe(scan.geometry);
    expect(held.getObjectByName(FLASH_NAME)).toBeDefined();
    expect(other.children[0]).toBe(before);
    expect((createGun('pistol')?.children[0] as Mesh).geometry).toBe(scan.geometry);
  });
});
