import type { Rect } from '@heist/shared';
import type { Turn } from '../plan';
import type { CityGeometry, Skin } from './CityGeometry';
import { Face } from './Face';

const TURNS: readonly Turn[] = [0, 1, 2, 3];

/** Things that stand by themselves: boxes, pipes and flat stretches of floor. */
export class Solids {
  constructor(readonly out: CityGeometry) {}

  /** Looks up; the picture lies along the streets. */
  flat(skin: Skin, r: Rect, y: number, shade = 1): void {
    const k = 1 / skin.tile;
    this.out.vertex(r.minX, y, r.minZ, 0, 1, 0, r.minX * k, r.minZ * k, skin, shade);
    this.out.vertex(r.minX, y, r.maxZ, 0, 1, 0, r.minX * k, r.maxZ * k, skin, shade);
    this.out.vertex(r.maxX, y, r.maxZ, 0, 1, 0, r.maxX * k, r.maxZ * k, skin, shade);
    this.out.vertex(r.maxX, y, r.minZ, 0, 1, 0, r.maxX * k, r.minZ * k, skin, shade);
    this.out.closeQuad();
  }

  /** Four walls and a lid, darker at the foot, as where it meets the ground. */
  box(skin: Skin, r: Rect, y0: number, y1: number, lid: Skin = skin, foot = 0.8): void {
    for (const turn of TURNS) {
      const f = new Face(this.out, r, turn);
      f.panel(skin, { u0: 0, u1: f.length, v0: y0, v1: y1 }, 0, foot);
    }
    this.flat(lid, r, y1);
  }

  /** A box around a middle. */
  block(skin: Skin, x: number, z: number, w: number, d: number, y0: number, y1: number): void {
    this.box(skin, around(x, z, w, d), y0, y1);
  }

  /** A round wall from radius `r0` at the bottom to `r1` at the top. With `lid` it is closed. */
  tube(
    skin: Skin,
    x: number,
    z: number,
    r0: number,
    r1: number,
    y0: number,
    y1: number,
    sides = 10,
    lid = true,
  ): void {
    const { out } = this;
    const k = 1 / skin.tile;
    const slope = Math.hypot(y1 - y0, r0 - r1) || 1;
    const [flat, up] = [(y1 - y0) / slope, (r0 - r1) / slope];
    const first = out.next;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const u = a * Math.max(r0, r1) * k;
      out.vertex(x + s * r0, y0, z + c * r0, s * flat, up, c * flat, u, -y0 * k, skin, 0.85);
      out.vertex(x + s * r1, y1, z + c * r1, s * flat, up, c * flat, u, -y1 * k, skin);
    }
    for (let i = 0; i < sides; i++) {
      const a = first + i * 2;
      out.triangle(a, a + 2, a + 3);
      out.triangle(a, a + 3, a + 1);
    }
    if (!lid || r1 < 0.01) return;
    const rim = out.next;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const [px, pz] = [Math.sin(a) * r1, Math.cos(a) * r1];
      out.vertex(x + px, y1, z + pz, 0, 1, 0, px * k, pz * k, skin);
    }
    for (let i = 1; i + 1 < sides; i++) out.triangle(rim, rim + i, rim + i + 1);
  }
}

export const around = (x: number, z: number, w: number, d: number): Rect => ({
  minX: x - w / 2,
  maxX: x + w / 2,
  minZ: z - d / 2,
  maxZ: z + d / 2,
});

export const shrink = (r: Rect, by: number): Rect => ({
  minX: r.minX + by,
  maxX: r.maxX - by,
  minZ: r.minZ + by,
  maxZ: r.maxZ - by,
});
