import { Data3DTexture, LinearFilter, RGFormat, RepeatWrapping, UnsignedByteType } from 'three';

/** Voxels a side. The noise repeats without a seam. */
export const NOISE_SIZE = 64;

/** The same numbers on every computer. */
function randomFrom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Round billows: 1 in the middle of one, 0 far from all (Worley noise), `cells` of them a side. */
function billows(size: number, cells: number, seed: number): Float32Array {
  const random = randomFrom(seed);
  const at = new Float32Array(cells ** 3 * 3).map(() => random());
  const out = new Float32Array(size ** 3);
  const step = cells / size;
  const wrap = (i: number) => (i + cells) % cells;
  let o = 0;
  for (let z = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const px = x * step;
        const py = y * step;
        const pz = z * step;
        const cx = Math.floor(px);
        const cy = Math.floor(py);
        const cz = Math.floor(pz);
        let nearest = 9;
        for (let k = -1; k <= 1; k++)
          for (let j = -1; j <= 1; j++)
            for (let i = -1; i <= 1; i++) {
              const c = (wrap(cx + i) + cells * (wrap(cy + j) + cells * wrap(cz + k))) * 3;
              const dx = cx + i + (at[c] ?? 0) - px;
              const dy = cy + j + (at[c + 1] ?? 0) - py;
              const dz = cz + k + (at[c + 2] ?? 0) - pz;
              nearest = Math.min(nearest, dx * dx + dy * dy + dz * dz);
            }
        out[o++] = Math.max(0, 1 - Math.sqrt(nearest));
      }
  return out;
}

/** Smooth hills and valleys (value noise), 0 to 1. */
function hills(size: number, cells: number, seed: number): Float32Array {
  const random = randomFrom(seed);
  const at = new Float32Array(cells ** 3).map(() => random());
  const out = new Float32Array(size ** 3);
  const step = cells / size;
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  let o = 0;
  for (let z = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const cx = Math.floor(x * step);
        const cy = Math.floor(y * step);
        const cz = Math.floor(z * step);
        const tx = ease(x * step - cx);
        const ty = ease(y * step - cy);
        const tz = ease(z * step - cz);
        const v = (i: number, j: number, k: number) =>
          at[((cx + i) % cells) + cells * (((cy + j) % cells) + cells * ((cz + k) % cells))] ?? 0;
        const near = lerp(lerp(v(0, 0, 0), v(1, 0, 0), tx), lerp(v(0, 1, 0), v(1, 1, 0), tx), ty);
        const far = lerp(lerp(v(0, 0, 1), v(1, 0, 1), tx), lerp(v(0, 1, 1), v(1, 1, 1), tx), ty);
        out[o++] = lerp(near, far, tz);
      }
  return out;
}

/**
 * The stuff clouds are made of, two numbers a voxel: red the shape of whole clouds (hills with
 * billows on them), green finer billows to eat their edges away with.
 */
export function cloudNoise(size = NOISE_SIZE): Uint8Array {
  const soft = [hills(size, 4, 11), hills(size, 8, 12), hills(size, 16, 13)];
  const round = [billows(size, 4, 21), billows(size, 8, 22), billows(size, 16, 23)];
  const out = new Uint8Array(size ** 3 * 2);
  const of = (all: Float32Array[], i: number, shares: readonly number[]) =>
    all.reduce((sum, one, k) => sum + (one[i] ?? 0) * (shares[k] ?? 0), 0);
  for (let i = 0; i < size ** 3; i++) {
    const hill = of(soft, i, [0.55, 0.3, 0.15]);
    const billow = of(round, i, [0.6, 0.28, 0.12]);
    // Hills lifted by billows: a cloud is round on the outside.
    const shape = (hill - (1 - billow) * 0.55) / (1 - (1 - billow) * 0.55);
    out[i * 2] = Math.round(255 * Math.min(1, Math.max(0, shape)));
    out[i * 2 + 1] = Math.round(255 * Math.min(1, of(round, i, [0.2, 0.45, 0.35]) * 1.25));
  }
  return out;
}

export function cloudNoiseTexture(): Data3DTexture {
  const texture = new Data3DTexture(cloudNoise(), NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
  texture.format = RGFormat;
  texture.type = UnsignedByteType;
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}
