import {
  DataArrayTexture,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import { z } from 'zod';
import type { Skin, Tint } from './CityGeometry';

/** The photographed surfaces the city is built from (tools/city/build-surfaces.mjs). */
export const SURFACES = [
  'brickRed',
  'brickBrown',
  'brickDark',
  'brickPainted',
  'limestone',
  'granite',
  'concrete',
  'concreteOld',
  'stucco',
  'plaster',
  'corrugated',
  'metal',
  'shutter',
  'planks',
  'felt',
  'gravel',
  'asphalt',
  'asphaltFine',
  'paving',
  'pavers',
  'turf',
  'earth',
  'sand',
  'rock',
] as const;
export type Surface = (typeof SURFACES)[number];

const manifestSchema = z.object({
  version: z.literal(1),
  size: z.number().int().positive(),
  surfaces: z.array(
    z.object({ name: z.enum(SURFACES), metres: z.number().positive(), hash: z.string() }),
  ),
});
export type SurfaceManifest = z.infer<typeof manifestSchema>;

export function parseSurfaces(json: unknown): SurfaceManifest {
  const manifest = manifestSchema.parse(json);
  const missing = SURFACES.filter((s) => !manifest.surfaces.some((m) => m.name === s));
  if (missing.length) throw new Error(`surfaces.json lacks ${missing.join(', ')}`);
  return manifest;
}

const PLAIN: Tint = [1, 1, 1];

/** Knows which layer a surface is and how large it is, so that builders only name it. */
export class Skins {
  private readonly at: ReadonlyMap<Surface, { layer: number; tile: number }>;
  private readonly names: readonly Surface[];

  constructor(manifest: SurfaceManifest) {
    this.names = manifest.surfaces.map((s) => s.name);
    this.at = new Map(
      manifest.surfaces.map((s, layer) => [s.name, { layer, tile: s.metres }] as const),
    );
  }

  /** What a layer is a picture of. */
  surfaceOf(layer: number): Surface {
    const name = this.names[layer];
    if (!name) throw new Error(`no surface at ${layer}`);
    return name;
  }

  /** `scale` stretches the picture: 2 shows everything twice as large. */
  skin(surface: Surface, tint: Tint = PLAIN, scale = 1): Skin {
    const s = this.at.get(surface);
    if (!s) throw new Error(`no surface ${surface}`);
    return { layer: s.layer, tile: s.tile * scale, tint };
  }
}

/** The surfaces as the graphics card has them: colour, and relief with roughness. */
export interface SurfaceTextures {
  readonly colour: DataArrayTexture;
  readonly relief: DataArrayTexture;
}

export function surfaceArray(size: number, layers: number, colour: boolean): DataArrayTexture {
  const texture = new DataArrayTexture(
    new Uint8Array(size * size * 4 * layers),
    size,
    size,
    layers,
  );
  texture.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  return texture;
}

async function pixels(url: string, size: number): Promise<Uint8ClampedArray> {
  const got = await fetch(url);
  if (!got.ok) throw new Error(`${url}: ${got.status}`);
  const bitmap = await createImageBitmap(await got.blob(), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d canvas');
  ctx.drawImage(bitmap, 0, 0, size, size);
  bitmap.close();
  return ctx.getImageData(0, 0, size, size).data;
}

/** Downloads all surfaces (5.7 MB) and stacks them into two texture arrays. */
export async function loadSurfaces(
  baseUrl = '/city/surfaces/',
): Promise<{ skins: Skins; textures: SurfaceTextures }> {
  const manifest = parseSurfaces(await (await fetch(`${baseUrl}surfaces.json`)).json());
  const { size, surfaces } = manifest;
  const colour = surfaceArray(size, surfaces.length, true);
  const relief = surfaceArray(size, surfaces.length, false);
  const bytes = size * size * 4;
  const put = async (into: DataArrayTexture, file: string, hash: string, layer: number) => {
    const data = await pixels(`${baseUrl}${file}?v=${hash}`, size);
    (into.image.data as Uint8Array).set(data, bytes * layer);
  };
  await Promise.all(
    surfaces.flatMap(({ name, hash }, layer) => [
      put(colour, `${name}.webp`, hash, layer),
      put(relief, `${name}-d.avif`, hash, layer),
    ]),
  );
  colour.needsUpdate = true;
  relief.needsUpdate = true;
  return { skins: new Skins(manifest), textures: { colour, relief } };
}
