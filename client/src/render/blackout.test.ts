import { describe, expect, it } from 'vitest';
import { Vector4 } from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { vec3 } from 'three/tsl';
import { Blackout, obeyBlackout } from './blackout';

describe('Blackout', () => {
  it('goes dark, stays dark and comes back', () => {
    const at = new Vector4();
    const b = new Blackout(() => false, at);
    b.cut(10, 20, 40, 5);
    b.update(1);
    expect(at.toArray()).toEqual([10, 20, 40, 0.92]);
    b.update(3);
    expect(b.dark).toBe(0.92);
    b.update(2);
    expect(b.dark).toBe(0);
  });

  it('never flickers for somebody who asked for less motion', () => {
    const b = new Blackout(() => true, new Vector4());
    b.cut(0, 0, 40, 5);
    let last = 0;
    for (let i = 0; i < 25; i++) {
      b.update(0.02);
      expect(b.dark).toBeGreaterThanOrEqual(last);
      last = b.dark;
    }
  });
});

describe('obeyBlackout', () => {
  it('dims what a lit material gives off, on top of nodes of its own', () => {
    const plain = obeyBlackout(new MeshStandardNodeMaterial());
    expect(plain.emissiveNode).not.toBeNull();
    const own = new MeshStandardNodeMaterial();
    own.emissiveNode = vec3(1);
    const before = own.emissiveNode;
    expect(obeyBlackout(own)).toBe(own);
    expect(own.emissiveNode).not.toBe(before);
    expect(own.opacityNode).toBeNull();
  });

  it('fades an unlit material, which is all light', () => {
    const m = obeyBlackout(new MeshBasicNodeMaterial());
    expect(m.opacityNode).not.toBeNull();
  });
});
