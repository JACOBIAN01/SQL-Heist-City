import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CityLayout, OutskirtsLayout, Ramp } from '@heist/shared';
import { part } from '../../render/bakedPart';

const WOOD = 0x8a6844;
const DARK_WOOD = 0x5c4630;
const WHITE = 0xd9d7cf;
const YELLOW = 0xd9a520;

type At = readonly [number, number, number];
const block = (w: number, h: number, d: number, color: number, at: At, glow = 0) =>
  part(new BoxGeometry(w, h, d), color, at, 0, glow);

const merged = (parts: BufferGeometry[]): BufferGeometry =>
  mergeGeometries(parts) ?? new BufferGeometry();

/** A flat strip on the road, y up. */
const stripe = (x: number, z: number, w: number, d: number, color: number): BufferGeometry => {
  const y = 0.03;
  const g = new BufferGeometry();
  const [a, b, c, e] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
  g.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([a, y, c, a, y, e, b, y, e, a, y, c, b, y, e, b, y, c]),
      3,
    ),
  );
  return part(g, color, [0, 0, 0]);
};

/** Lane lines of the highway and of the streets that run out to it. */
export function markings(city: CityLayout, o: OutskirtsLayout): BufferGeometry {
  const out: BufferGeometry[] = [];
  const half = city.settings.streetWidth / 2 + 1;
  const inner = o.road - o.roadWidth / 2;
  const edge = o.roadWidth / 2 - 0.5;
  const lines = city.streetLinesX;
  const atJunction = (t: number) => lines.some((l) => Math.abs(l - t) < half);
  for (const side of [-1, 1])
    for (const alongX of [true, false]) {
      const put = (t: number, off: number, long: number, color: number) => {
        const across = side * o.road + off;
        out.push(
          alongX ? stripe(t, across, long, 0.16, color) : stripe(across, t, 0.16, long, color),
        );
      };
      for (let t = -inner + 3; t < inner; t += 6) {
        if (atJunction(t)) continue;
        for (const off of [-0.18, 0.18]) put(t, off, 5.8, YELLOW);
        for (const off of [-5, 5]) put(t, off, 2.6, WHITE);
        put(t, -side * edge, 5.8, WHITE);
      }
      for (let t = -inner; t < inner; t += 6) put(t + 3, side * edge, 6, WHITE);
      // The street's own line, out to where it has to give way.
      for (const l of lines) {
        const mid = (side * (city.halfSize + inner - 2)) / 2;
        const long = inner - city.halfSize - 3;
        for (const off of [-0.18, 0.18])
          out.push(
            alongX
              ? stripe(l + off, mid, 0.14, long, YELLOW)
              : stripe(mid, l + off, long, 0.14, YELLOW),
          );
        const stop = side * (inner - 0.8);
        const right = alongX ? -side : side;
        for (let k = 0; k < 5; k++) {
          const at = l + right * (0.9 + k * 1.05);
          out.push(
            alongX ? stripe(at, stop, 0.6, 0.45, WHITE) : stripe(stop, at, 0.45, 0.6, WHITE),
          );
        }
      }
    }
  return merged(out);
}

/** The pier: planks, posts, rails and lamps, with a hut at the end of it. */
export function pierShape(o: OutskirtsLayout): BufferGeometry {
  const { minX, maxX, minZ, maxZ } = o.pier;
  const w = maxX - minX;
  const x = (minX + maxX) / 2;
  const out: BufferGeometry[] = [];
  for (let z = minZ - 1; z < maxZ; z += 1)
    out.push(block(w, 0.12, 0.94, (z | 0) % 3 ? WOOD : DARK_WOOD, [x, -0.04, z + 0.5]));
  for (const at of [minX + 0.1, maxX - 0.1]) {
    for (let z = minZ; z <= maxZ; z += 4) {
      out.push(part(new CylinderGeometry(0.18, 0.2, 6, 6), DARK_WOOD, [at, -2.2, z]));
      out.push(block(0.1, 1.1, 0.1, WHITE, [at, 0.55, z]));
    }
    for (const y of [0.55, 1.05])
      out.push(block(0.07, 0.07, maxZ - minZ, WHITE, [at, y, (minZ + maxZ) / 2]));
    for (let z = minZ + 6; z < maxZ; z += 11) {
      out.push(block(0.1, 3.4, 0.1, 0x24282c, [at, 1.7, z]));
      out.push(block(0.3, 0.3, 0.3, 0xffd9a0, [at, 3.4, z], 1));
    }
  }
  for (const y of [0.55, 1.05]) out.push(block(w, 0.07, 0.07, WHITE, [x, y, maxZ - 0.1]));
  return merged(out);
}

/** A ramp of planks on a frame: low end at −z/2, going up toward +z; stripes show the way. */
export function rampShape(r: Ramp): BufferGeometry {
  const long = r.dirX !== 0 ? r.rect.maxX - r.rect.minX : r.rect.maxZ - r.rect.minZ;
  const wide = r.dirX !== 0 ? r.rect.maxZ - r.rect.minZ : r.rect.maxX - r.rect.minX;
  const slope = r.height / long;
  const up = (s: number) => slope * s;
  const out: BufferGeometry[] = [];
  const quad = (p: readonly number[], color: number) => {
    const [a, b, c, d] = [p.slice(0, 3), p.slice(3, 6), p.slice(6, 9), p.slice(9, 12)];
    const g = new BufferGeometry();
    g.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([a, b, c, a, c, d].flat() as number[]), 3),
    );
    out.push(part(g, color, [0, 0, -long / 2]));
  };
  const h = wide / 2;
  const PLANKS = 12;
  for (let k = 0; k < PLANKS; k++) {
    const s = (long * k) / PLANKS;
    const e = (long * (k + 1)) / PLANKS;
    const color = k % 2 ? 0xc0873f : 0xa9742f;
    quad([-h, up(s), s, -h, up(e), e, h, up(e), e, h, up(s), s], color);
  }
  // Arrows up the middle, just over the planks.
  for (const s of [2, 5, 8]) {
    const y = (v: number) => up(v) + 0.02;
    for (const m of [-1, 1]) {
      const p = [
        m * 1.6,
        y(s),
        s,
        m * 1.6,
        y(s + 0.8),
        s + 0.8,
        0,
        y(s + 2),
        s + 2,
        0,
        y(s + 1.2),
        s + 1.2,
      ];
      quad(
        m > 0 ? [...p.slice(0, 3), ...p.slice(9, 12), ...p.slice(6, 9), ...p.slice(3, 6)] : p,
        WHITE,
      );
      quad(
        m > 0 ? p : [...p.slice(0, 3), ...p.slice(9, 12), ...p.slice(6, 9), ...p.slice(3, 6)],
        WHITE,
      );
    }
  }
  // Closed sides and back, striped as a warning.
  for (const m of [-1, 1]) {
    const p = [m * h, 0, 0, m * h, 0, long, m * h, up(long), long, m * h, 0.001, 0];
    quad(
      m > 0 ? p.slice() : [...p.slice(0, 3), ...p.slice(9, 12), ...p.slice(6, 9), ...p.slice(3, 6)],
      DARK_WOOD,
    );
    quad(
      m > 0 ? [...p.slice(0, 3), ...p.slice(9, 12), ...p.slice(6, 9), ...p.slice(3, 6)] : p.slice(),
      DARK_WOOD,
    );
  }
  const STRIPES = 8;
  for (let k = 0; k < STRIPES; k++) {
    const a = -h + (wide * k) / STRIPES;
    const b = a + wide / STRIPES;
    quad([a, 0, long, b, 0, long, b, r.height, long, a, r.height, long], k % 2 ? YELLOW : 0x26262a);
  }
  return merged(out);
}

/** One length of the fence at the edge of the world: a post and two wires, running toward +x. */
export function fenceShape(length: number): BufferGeometry {
  return merged([
    block(0.12, 1.4, 0.12, DARK_WOOD, [0, 0.55, 0]),
    block(length, 0.05, 0.05, 0x8d8f92, [length / 2, 0.6, 0]),
    block(length, 0.05, 0.05, 0x8d8f92, [length / 2, 1.1, 0]),
  ]);
}

/** A parasol and a towel, for the beach. */
export function parasolShape(): BufferGeometry {
  return merged([
    part(new CylinderGeometry(0.04, 0.04, 2.2, 5), WHITE, [0, 1.1, 0]),
    part(new ConeGeometry(1.5, 0.6, 8), 0xffffff, [0, 2.3, 0]),
    block(0.9, 0.04, 1.9, 0xffffff, [1.5, 0.03, 0.2]),
  ]);
}
