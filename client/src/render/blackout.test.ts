import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, MeshStandardMaterial, ShaderLib, Vector4 } from 'three';
import { Blackout, obeyBlackout } from './blackout';

const compile = (m: MeshStandardMaterial | MeshBasicMaterial, lib: 'standard' | 'basic') => {
  const { vertexShader, fragmentShader } = ShaderLib[lib];
  const shader = { uniforms: {} as Record<string, unknown>, vertexShader, fragmentShader };
  m.onBeforeCompile(shader as never, undefined as never);
  return shader;
};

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
  it('dims what shines, whether the material is lit or not, and keeps its own hook', () => {
    const lit = new MeshStandardMaterial();
    lit.onBeforeCompile = (s) => void (s.uniforms.uMine = { value: 1 });
    const a = compile(obeyBlackout(lit), 'standard');
    expect(a.uniforms).toHaveProperty('uMine');
    expect(a.uniforms).toHaveProperty('uBlackout');
    expect(a.fragmentShader).toContain('totalEmissiveRadiance *=');
    expect(a.vertexShader).toContain('vBlackoutAt =');
    const b = compile(obeyBlackout(new MeshBasicMaterial()), 'basic');
    expect(b.fragmentShader).toContain('diffuseColor.a *=');
  });
});
