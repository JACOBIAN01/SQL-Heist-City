import { letItRain } from '../../render/wetGround';
import { BufferAttribute, BufferGeometry, Color } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { Fn, mix, positionGeometry, varying, vec2, vec3 } from 'three/tsl';
import { GROUND } from './landMaterial';
import { hillAt, type CityLayout, type OutskirtsLayout } from '@heist/shared';

/** How far the land goes on past the edge of the world, so that nobody sees an end to it (m). */
export const BEYOND = 80;
/** Size of a patch of open ground, m. */
const PATCH = 6;
const COLOURS = {
  grass: 0x55703c,
  dry: 0x8a8350,
  rock: 0x77705f,
  sand: 0xd6bf8c,
  wet: 0x9a8760,
  paving: 0xa79d8e,
  asphalt: 0x303236,
} as const;

/** The land's height for the eye: the ground itself, higher still past the edge, and down into the sea. */
export function landHeight(o: OutskirtsLayout, x: number, z: number): number {
  if (z > o.waterZ) return -0.35 * (z - o.waterZ);
  const h = o.halfSize;
  const past = Math.max(Math.abs(x) - h, -z - h, 0);
  return hillAt(o.ground.hills, x, z) + 22 * smooth(past / BEYOND) * smooth((o.sandZ - z) / 60);
}

const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

/** The lines of a grid over [from, to] that has an edge exactly at each of `edges`. */
export function gridLines(from: number, to: number, edges: readonly number[]): number[] {
  const at = [from, ...edges.filter((e) => e > from && e < to).sort((a, b) => a - b), to];
  const out: number[] = [];
  for (let i = 0; i + 1 < at.length; i++) {
    const a = at[i] as number;
    const b = at[i + 1] as number;
    if (b - a < 1e-6) continue;
    const n = Math.max(1, Math.round((b - a) / PATCH));
    for (let k = 0; k < n; k++) out.push(a + ((b - a) * k) / n);
  }
  out.push(to);
  return out;
}

type Surface = 'asphalt' | 'paving' | 'sand' | 'land';

/** What the ground is made of at (x, z), outside the city. */
export function surfaceAt(city: CityLayout, o: OutskirtsLayout, x: number, z: number): Surface {
  const inner = o.road - o.roadWidth / 2;
  const outer = o.road + o.roadWidth / 2;
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const far = Math.max(ax, az);
  if (far > inner && far < outer) return 'asphalt';
  const half = city.settings.streetWidth / 2;
  if (far <= inner) {
    const line = (lines: readonly number[], v: number) => lines.some((l) => Math.abs(l - v) < half);
    if (az > city.halfSize && ax < city.halfSize && line(city.streetLinesX, x)) return 'asphalt';
    if (ax > city.halfSize && az < city.halfSize && line(city.streetLinesZ, z)) return 'asphalt';
    return 'land';
  }
  if (z > o.sandZ) return 'sand';
  if (z > outer && ax < o.road) return 'paving';
  return 'land';
}

/**
 * The land round the city as four pieces (one a side, so that only what is in view is drawn). Roads
 * are part of it: the grid has its lines along their edges, so nothing lies on top of anything.
 */
export function landGeometry(city: CityLayout, o: OutskirtsLayout): BufferGeometry[] {
  const c = city.halfSize;
  const e = o.halfSize + BEYOND;
  const half = city.settings.streetWidth / 2;
  const roads = [o.road - o.roadWidth / 2, o.road + o.roadWidth / 2];
  const both = (v: readonly number[]) => v.flatMap((k) => [-k, k]);
  const streets = (lines: readonly number[]) => lines.flatMap((l) => [l - half, l + half]);
  const xs = gridLines(-e, e, [...both([c, o.road, ...roads]), ...streets(city.streetLinesX)]);
  const zs = gridLines(-e, o.waterZ + 12, [
    ...both([c, o.road, ...roads]),
    ...streets(city.streetLinesZ),
    o.sandZ,
    o.waterZ,
  ]);
  const sides: { pos: number[]; col: number[]; nor: number[]; kind: number[] }[] = Array.from(
    { length: 4 },
    () => ({
      pos: [],
      col: [],
      nor: [],
      kind: [],
    }),
  );
  const colour = new Color();
  const corner = (side: (typeof sides)[number], x: number, z: number, surface: Surface) => {
    const y = landHeight(o, x, z);
    const sx = (landHeight(o, x + 1, z) - landHeight(o, x - 1, z)) / 2;
    const sz = (landHeight(o, x, z + 1) - landHeight(o, x, z - 1)) / 2;
    const len = Math.hypot(sx, 1, sz);
    side.pos.push(x, y, z);
    side.nor.push(-sx / len, 1 / len, -sz / len);
    paint(colour, surface, x, z, y, Math.hypot(sx, sz), o);
    side.col.push(colour.r, colour.g, colour.b);
    side.kind.push(GROUND[surface]);
  };
  for (let i = 0; i + 1 < xs.length; i++)
    for (let j = 0; j + 1 < zs.length; j++) {
      const x0 = xs[i] as number;
      const x1 = xs[i + 1] as number;
      const z0 = zs[j] as number;
      const z1 = zs[j + 1] as number;
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      if (Math.abs(mx) < c && Math.abs(mz) < c) continue; // the city draws its own
      const surface = surfaceAt(city, o, mx, mz);
      const side = sides[
        Math.abs(mx) > Math.abs(mz) ? (mx > 0 ? 0 : 1) : mz > 0 ? 2 : 3
      ] as (typeof sides)[number];
      corner(side, x0, z0, surface);
      corner(side, x0, z1, surface);
      corner(side, x1, z1, surface);
      corner(side, x0, z0, surface);
      corner(side, x1, z1, surface);
      corner(side, x1, z0, surface);
    }
  return sides.map(({ pos, col, nor, kind }) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('aGround', new BufferAttribute(new Float32Array(kind), 1));
    return g;
  });
}

const other = new Color();

function paint(
  out: Color,
  surface: Surface,
  x: number,
  z: number,
  height: number,
  slope: number,
  o: OutskirtsLayout,
): void {
  if (surface === 'sand') {
    out.setHex(COLOURS.sand);
    out.lerp(other.setHex(COLOURS.wet), smooth((z - o.waterZ + 5) / 6));
    return;
  }
  if (surface !== 'land') {
    out.setHex(COLOURS[surface]);
    return;
  }
  // Patches of dry grass, more of it higher up; bare rock where it is steep.
  const patch = 0.5 + 0.5 * Math.sin(x * 0.11 + 2) * Math.sin(z * 0.09 - x * 0.04);
  out.setHex(COLOURS.grass);
  out.lerp(other.setHex(COLOURS.dry), Math.min(1, patch * 0.45 + smooth(height / 18) * 0.5));
  out.lerp(other.setHex(COLOURS.rock), smooth((slope - 0.26) / 0.2) * 0.8);
}

const landHash = Fn(([p]: [Node<'vec2'>]) =>
  p.dot(vec2(12.9898, 78.233)).sin().mul(43758.5453).fract(),
);
const landNoise = Fn(([p]: [Node<'vec2'>]) => {
  const i = p.floor().toVar();
  const f = p.fract().toVar();
  const s = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  return mix(
    mix(landHash(i), landHash(i.add(vec2(1, 0))), s.x),
    mix(landHash(i.add(vec2(0, 1))), landHash(i.add(vec2(1, 1))), s.x),
    s.y,
  );
});

/** Ground that is not one flat colour: a fine grain by position, so that speed can be felt on it. */
export function landMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.name = 'land';
  const at = varying(positionGeometry.xz);
  m.colorNode = vec3(
    landNoise(at.mul(2.3))
      .mul(0.26)
      .add(landNoise(at.mul(0.35)).mul(0.18))
      .add(0.78),
  );
  // Grass drinks: only its lowest places stand under water.
  return letItRain(m, 0.55);
}
