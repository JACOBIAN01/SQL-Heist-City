import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  RepeatWrapping,
} from 'three';
import type { MeshStandardNodeMaterial, Node } from 'three/webgpu';
import {
  Fn,
  If,
  cameraViewMatrix,
  dFdx,
  float,
  materialColor,
  materialRoughness,
  mix,
  normalView,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  texture,
  time,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { indoors } from './rooms';

/** How wet the streets are: 0 dry, 1 with puddles standing in them. */
export const wetness = uniform(0);
/** How hard it rains now, 0 to 1: rings in the puddles. */
export const raining = uniform(0);

/**
 * What wetness leaves of a road's roughness. Only standing water is smooth enough to mirror
 * things (`ROUGHEST` in reflections.ts): following a ray for every dot of damp road took 8 ms.
 */
const DAMP = 0.62;

/** Seconds of the hardest rain until the streets are soaked, and until they are dry again. */
const SOAKS = 25;
const DRIES = 110;

/** The wetness after `seconds` of this rain (0 to 1). */
export function wetter(wet: number, rain: number, seconds: number): number {
  const next = rain > 0.05 ? wet + (seconds / SOAKS) * rain : wet - seconds / DRIES;
  return Math.min(1, Math.max(0, next));
}

const hash = (p: Node<'vec2'>): Node<'float'> => {
  const q = vec3(p.x, p.y, p.x).mul(0.1031).fract();
  const r = q.add(q.dot(q.yzx.add(33.33)));
  return r.x.add(r.y).mul(r.z).fract();
};

/** Dots a side of the picture of the ground's hollows. */
const HOLLOWS = 256;

/** How high the ground lies, 0 to 255: hills of 16 dots with smaller ones on them, without a seam. */
export function hollowMap(size = HOLLOWS): Uint8Array {
  let seed = 90210;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const sum = new Float32Array(size * size);
  for (const [cells, share] of [
    [size / 16, 0.62],
    [size / 4, 0.26],
    [size, 0.12],
  ] as const) {
    const at = new Float32Array(cells * cells).map(() => random());
    const step = cells / size;
    const ease = (t: number) => t * t * (3 - 2 * t);
    const v = (x: number, y: number) => at[(x % cells) + cells * (y % cells)] ?? 0;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const cx = Math.floor(x * step);
        const cy = Math.floor(y * step);
        const tx = ease(x * step - cx);
        const ty = ease(y * step - cy);
        const top = v(cx, cy) * (1 - tx) + v(cx + 1, cy) * tx;
        const low = v(cx, cy + 1) * (1 - tx) + v(cx + 1, cy + 1) * tx;
        sum[x + size * y] = (sum[x + size * y] ?? 0) + share * (top * (1 - ty) + low * ty);
      }
  }
  return new Uint8Array(sum.map((h) => Math.round(h * 255)));
}

let map: DataTexture | undefined;
/** Soft uneven spots, 0 … 1, that repeat without a seam. */
export function hollows(): DataTexture {
  if (map) return map;
  map = new DataTexture(hollowMap(), HOLLOWS, HOLLOWS, RedFormat);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
/** Metres that one copy of the map covers. */
const COVERS = 72;

/** One layer of rings that spread where drops fall: which way they tip the water. */
const rings = (p: Node<'vec2'>, shift: number): Node<'vec2'> => {
  const cell = p.floor();
  const own = hash(cell.add(shift));
  const age = time.mul(1.4).add(own.mul(7)).fract();
  // Each drop of a square falls somewhere else than the one before.
  const turn = time.mul(1.4).add(own.mul(7)).floor();
  const middle = vec2(hash(cell.add(turn.mul(3.1))), hash(cell.add(turn.mul(5.7)).add(9))).mul(0.5);
  const to = p.fract().sub(middle.add(0.25)).toVar();
  const far = to.length().max(0.001).toVar();
  const wave = far.sub(age.mul(0.42));
  const ring = smoothstep(0.05, 0, wave.abs()).mul(wave.mul(95).sin());
  const shows = own.lessThan(raining).select(1, 0);
  return to.div(far).mul(ring).mul(age.oneMinus()).mul(shows);
};

/**
 * Rain on the streets (56.2): what lies flat grows darker and shiny when it is wet, and water
 * stands in its hollows, still as a mirror but for the rings of the drops.
 * Give the material its own nodes first; this builds on them.
 * Pattern: Decorator — Why: roads, pavements, fields and paint are different materials, and all of
 * them get wet in the same way.
 */
export function letItRain<M extends MeshStandardNodeMaterial>(material: M, deep = 1): M {
  const colour = (material.colorNode ?? vec4(materialColor, 1)) as Node<'vec4'>;
  const rough = (material.roughnessNode ?? materialRoughness) as Node<'float'>;
  const relief = (material.normalNode ?? normalView) as Node<'vec3'>;
  /** Wet (x), under water (y), and how the water is tipped (zw). */
  const water = Fn(() => {
    const out = vec4(0).toVar();
    // How far one step on the screen goes: far rings would only flicker.
    const step = dFdx(positionWorld.xz).length().toVar();
    const read = (metres: number) => texture(hollows(), positionWorld.xz.div(metres)).r;
    const low = read(COVERS)
      .mul(0.6)
      .add(read(COVERS / 4.7).mul(0.4))
      .toVar();
    If(wetness.greaterThan(0.005), () => {
      const flat = smoothstep(0.75, 0.95, normalWorldGeometry.y);
      const wet = wetness.mul(indoors().oneMinus()).toVar();
      const at = positionWorld.xz;
      const level = mix(1.02, 0.545, wet.mul(deep));
      const pool = smoothstep(level, level.add(0.07), low).mul(flat).toVar();
      out.assign(vec4(wet.mul(flat.mul(0.75).add(0.25)), pool, 0, 0));
      If(raining.greaterThan(0.02).and(pool.greaterThan(0.05)).and(step.lessThan(0.03)), () => {
        const tip = rings(at.mul(2.6), 0).add(rings(at.mul(4.3).add(0.5), 17));
        out.zw.assign(
          tip
            .mul(pool)
            .mul(smoothstep(0.03, 0.01, step))
            .mul(0.22),
        );
      });
    });
    return out;
  })().toVar();
  const dark = mix(1, 0.52, water.x).mul(mix(1, 0.7, water.y));
  material.colorNode = vec4(colour.rgb.mul(dark), colour.a ?? 1);
  material.roughnessNode = mix(rough, mix(rough.mul(DAMP), float(0.03), water.y), water.x);
  // Water is level, whatever lies under it.
  material.normalNode = mix(
    relief,
    cameraViewMatrix.transformDirection(vec3(water.z, 1, water.w).normalize()),
    water.y,
  ).normalize();
  return material;
}
