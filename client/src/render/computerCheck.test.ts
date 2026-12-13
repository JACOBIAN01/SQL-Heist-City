import { describe, expect, it } from 'vitest';
import { judgeComputer } from './computerCheck';

describe('judgeComputer', () => {
  it('is happy with an ordinary 2020 laptop', () => {
    const laptop = {
      webgl2: true,
      graphics: 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)',
      memoryGb: 8,
      cores: 8,
    };
    expect(judgeComputer(laptop)).toBe('ok');
  });

  it('warns about software drawing, little memory, few cores and no WebGL 2', () => {
    expect(judgeComputer({ webgl2: true, graphics: 'Google SwiftShader' })).toBe('no-graphics');
    expect(judgeComputer({ webgl2: true, graphics: 'Microsoft Basic Render Driver' })).toBe(
      'no-graphics',
    );
    expect(judgeComputer({ webgl2: true, memoryGb: 2 })).toBe('slow');
    expect(judgeComputer({ webgl2: true, cores: 2 })).toBe('slow');
    expect(judgeComputer({ webgl2: false })).toBe('cannot');
  });

  it('gives the benefit of the doubt where the browser says nothing', () => {
    expect(judgeComputer({ webgl2: true })).toBe('ok');
  });
});
