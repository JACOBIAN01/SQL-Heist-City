import { Matrix4, Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Gunfire } from './Gunfire';

describe('Gunfire', () => {
  const setup = () => {
    const street = { muzzle: vi.fn(), floor: () => 0 };
    const g = new Gunfire(new Scene(), street, () => ({ x: 0, y: 1, z: 0 }));
    return { g, street };
  };

  const shot = {
    muzzle: new Vector3(0, 1.4, -0.7),
    breech: new Vector3(0, 1.4, -0.1),
    way: new Vector3(0, 0, -1),
  };

  it('throws brass that lies flat on the floor and is gone after a while', () => {
    const { g, street } = setup();
    g.shot('rifle', shot);
    expect(street.muzzle).toHaveBeenCalledTimes(1);
    g.update(0.1);
    expect(g.casings.mesh.visible).toBe(true);
    for (let i = 0; i < 300; i++) g.update(1 / 60);
    const at = new Matrix4();
    g.casings.mesh.getMatrixAt(0, at);
    const long = new Vector3();
    at.extractBasis(long, new Vector3(), new Vector3());
    expect(at.elements[13]).toBeLessThan(0.012); // on the floor
    expect(at.elements[13]).toBeGreaterThan(0.005);
    expect(Math.abs(long.normalize().y)).toBeLessThan(0.03); // on its side
    expect(at.elements[12]).toBeGreaterThan(0.3); // out to the right
    for (let i = 0; i < 220; i++) g.update(0.1);
    expect(g.casings.mesh.visible).toBe(false);
  });

  it('keeps the case of a bolt-action rifle in it, and shows nothing far away', () => {
    const { g, street } = setup();
    g.shot('sniper', shot);
    g.update(0.1);
    expect(g.casings.mesh.visible).toBe(false);
    g.shot('rifle', { ...shot, muzzle: new Vector3(200, 1, 0) });
    expect(street.muzzle).toHaveBeenCalledTimes(1);
  });
});
