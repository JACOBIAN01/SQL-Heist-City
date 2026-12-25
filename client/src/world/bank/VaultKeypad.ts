import { Group, Mesh, MeshStandardMaterial, SphereGeometry, type Vector3 } from 'three';
import { mergeByMaterial } from '../../render/mergeByMaterial';
import type { BankMaterials } from './bankMaterials';
import { block } from './metalwork';

/** The panel the locks are worked at: a screen, keys, and one light per lock. */
export interface Keypad {
  readonly group: Group;
  readonly screen: MeshStandardMaterial;
  readonly leds: readonly MeshStandardMaterial[];
}

export const LOCKED = 0xd22a2a;
export const OPEN = 0x2ad25a;
export const CRACKING = 0xffb020;

/** A panel on the wall beside the door, facing the console side, with its cables in a pipe above. */
export function buildKeypad(
  at: { x: number; y: number; z: number },
  facing: Vector3,
  locks: number,
  materials: BankMaterials,
): Keypad {
  const { darkSteel, doorSteel, steel } = materials;
  const group = new Group();
  group.position.set(at.x, at.y, at.z);
  group.rotation.y = Math.atan2(facing.x, facing.z);
  const body = new Group();
  const put = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    body.add(mesh);
  };
  put(new Mesh(block(0.32, 0.5, 0.07), darkSteel), 0, 0, 0);
  put(new Mesh(block(0.29, 0.47, 0.012), steel), 0, 0, 0.038);
  // A hood over the screen keeps the light off it.
  put(new Mesh(block(0.28, 0.012, 0.07), darkSteel), 0, 0.2, 0.07);
  for (const x of [-0.134, 0.134])
    put(new Mesh(block(0.012, 0.14, 0.05), darkSteel), x, 0.135, 0.06);
  for (let row = 0; row < 4; row++)
    for (let column = 0; column < 3; column++)
      put(
        new Mesh(block(0.05, 0.032, 0.014), row === 3 && column !== 1 ? darkSteel : doorSteel),
        (column - 1) * 0.062,
        -0.05 - row * 0.043,
        0.048,
      );
  put(new Mesh(block(0.035, 1.2, 0.035), darkSteel), 0, 0.85, -0.005);
  group.add(...mergeByMaterial(body, 'keypad').children);
  const screen = new MeshStandardMaterial({
    color: 0x111111,
    emissive: LOCKED,
    emissiveIntensity: 1.2,
  });
  const panel = new Mesh(block(0.25, 0.11, 0.006), screen);
  panel.position.set(0, 0.13, 0.046);
  group.add(panel);
  const leds = Array.from({ length: Math.max(1, locks) }, (_, i) => {
    const material = new MeshStandardMaterial({
      color: 0x222222,
      emissive: 0x000000,
      emissiveIntensity: 1.5,
    });
    const led = new Mesh(new SphereGeometry(0.012, 12, 8), material);
    led.position.set(-0.11 + (0.22 * (i + 0.5)) / Math.max(1, locks), 0.025, 0.046);
    group.add(led);
    return material;
  });
  return { group, screen, leds };
}
