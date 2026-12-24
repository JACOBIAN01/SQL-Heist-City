import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Lightning, flashAt, strokeIn } from './Lightning';

const firstStroke = () => {
  for (let ms = 0; ; ms += 9000) {
    const s = strokeIn(ms);
    if (s) return s;
  }
};

describe('strokeIn', () => {
  it('is the same for everyone, and does not come all the time', () => {
    const strokes = Array.from({ length: 200 }, (_, i) => strokeIn(i * 9000));
    expect(strokes).toEqual(Array.from({ length: 200 }, (_, i) => strokeIn(i * 9000 + 8000)));
    const n = strokes.filter(Boolean).length;
    expect(n).toBeGreaterThan(70);
    expect(n).toBeLessThan(160);
  });
});

describe('flashAt', () => {
  it('flashes no more than three times in a second', () => {
    let peaks = 0;
    for (let ms = 1; ms < 1000; ms++)
      if (flashAt(ms) > flashAt(ms - 1) && flashAt(ms) >= flashAt(ms + 1)) peaks++;
    expect(peaks).toBeLessThanOrEqual(3);
    expect(flashAt(-5)).toBe(0);
    expect(flashAt(600)).toBe(0);
  });
});

describe('Lightning', () => {
  it('flashes in a storm, with the thunder after it', () => {
    const thunder = vi.fn();
    const l = new Lightning(thunder);
    const s = firstStroke();
    expect(l.update(s.at + 30, 1, new Vector3(), false)).toBeGreaterThan(0.3);
    expect(l.bolt.visible).toBe(true);
    expect(thunder).not.toHaveBeenCalled();
    l.update(s.at + 10_000, 1, new Vector3(), false);
    expect(thunder).toHaveBeenCalledOnce();
  });

  it('is only a soft glow for those who asked for less motion, and never comes without rain', () => {
    const l = new Lightning(vi.fn());
    const s = firstStroke();
    expect(l.update(s.at + 30, 0.4, new Vector3(), false)).toBe(0);
    expect(l.update(s.at + 30, 1, new Vector3(), true)).toBeLessThan(0.25);
    expect(l.bolt.visible).toBe(false);
  });
});
