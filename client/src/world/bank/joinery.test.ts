import { describe, expect, it } from 'vitest';
import type { WallFinish } from '@heist/shared';
import type { BankSurface } from './bankMaterials';
import { JOINERY, fitWall, frame, layWall, strip, type WallFace } from './joinery';
import { SurfaceBatch } from './SurfaceBatch';

const faces: WallFace[] = [
  { alongX: true, fixed: 5, side: 1 },
  { alongX: true, fixed: 5, side: -1 },
  { alongX: false, fixed: 5, side: 1 },
  { alongX: false, fixed: 5, side: -1 },
];
const piece = { u0: 0, u1: 4, y0: 3, y1: 5.7 };

/** Calls `each` with every triangle's corners, its normal and how far its corners stand out. */
function check(b: SurfaceBatch, w: WallFace) {
  const outs: number[] = [];
  for (let i = 0; i < b.position.length; i += 9) {
    const p = b.position.slice(i, i + 9) as number[];
    const [ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, cx = 0, cy = 0, cz = 0] = p;
    const n = b.normal.slice(i, i + 3) as number[];
    const cross = [
      (by - ay) * (cz - az) - (bz - az) * (cy - ay),
      (bz - az) * (cx - ax) - (bx - ax) * (cz - az),
      (bx - ax) * (cy - ay) - (by - ay) * (cx - ax),
    ];
    // Drawn from the side its normal points to, and lying square to that normal.
    const along = cross.reduce((sum, v, k) => sum + v * (n[k] ?? 0), 0);
    expect(along / Math.hypot(...cross)).toBeCloseTo(1, 3);
    for (const k of [0, 3, 6])
      outs.push(((w.alongX ? (p[k + 2] ?? 0) : (p[k] ?? 0)) - w.fixed) * w.side);
  }
  return { least: Math.min(...outs), most: Math.max(...outs) };
}

describe('joinery', () => {
  const finishes: WallFinish[] = ['plaster', 'panel', 'marble', 'steel'];

  it.each(finishes)('fits a wall of %s close to it, facing the room, on every side', (finish) => {
    for (const w of faces) {
      const batches = new Map<BankSurface, SurfaceBatch>();
      const batch = (s: BankSurface) => {
        const b = batches.get(s) ?? new SurfaceBatch();
        batches.set(s, b);
        return b;
      };
      layWall(batch, w, piece, finish, 3);
      fitWall(batch, w, piece, finish, 3, 5.7);
      for (const b of batches.values()) {
        const { least, most } = check(b, w);
        expect(least).toBeGreaterThan(-1e-6);
        expect(most).toBeLessThan(JOINERY.deepest);
      }
    }
  });

  it('gives a wall over a door a cornice, but no skirting', () => {
    const w = faces[0] as WallFace;
    const used: BankSurface[] = [];
    fitWall(
      (s) => {
        used.push(s);
        return new SurfaceBatch();
      },
      w,
      { ...piece, y0: 5.4 },
      'panel',
      3,
      5.7,
    );
    expect(used).toEqual(['moulding']);
  });

  it('closes the ends of a strip and mitres a frame', () => {
    const w = faces[2] as WallFace;
    const b = new SurfaceBatch();
    const profile = [
      [0, 0],
      [0.02, 0.01],
      [0, 0.03],
    ] as const;
    strip(b, w, piece, 3, profile);
    expect(b.position.length / 9).toBe(2 * 2 + 2);
    const f = new SurfaceBatch();
    frame(f, w, piece, profile);
    expect(f.position.length / 9).toBe(4 * 2 * 2);
    check(f, w);
  });
});
