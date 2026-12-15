import { describe, expect, it } from 'vitest';
import { sameOutput } from './compareOutput';

describe('sameOutput (52.3)', () => {
  it('compares line by line, forgiving trailing spaces, CRLF and trailing blank lines', () => {
    expect(sameOutput('1 \n2\n\n\n', '1\n2', 'lines')).toBe(true);
    expect(sameOutput('1\r\n2\r\n', '1\n2\n', 'lines')).toBe(true);
    expect(sameOutput('', '\n', 'lines')).toBe(true);
  });

  it('still cares about leading spaces, blank lines inside and order', () => {
    expect(sameOutput(' 1\n2', '1\n2', 'lines')).toBe(false);
    expect(sameOutput('1\n\n2', '1\n2', 'lines')).toBe(false);
    expect(sameOutput('2\n1', '1\n2', 'lines')).toBe(false);
  });

  it('compares byte for byte when asked', () => {
    expect(sameOutput('1\n', '1\n', 'exact')).toBe(true);
    expect(sameOutput('1', '1\n', 'exact')).toBe(false);
  });
});
