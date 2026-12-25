import {
  DataArrayTexture,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import { z } from 'zod';
import { dropCopyOnceUploaded } from '../../../render/dropCopy';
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
    z.object({ name: z.string(), metres: z.number().positive(), hash: z.string() }),
  ),
});

/** What a folder of surfaces holds, in the order of their layers. */
export interface Manifest<Name extends string> {
  readonly size: number;
  readonly surfaces: readonly {
    readonly name: Name;
    readonly metres: number;
    readonly hash: string;
  }[];
}
export type SurfaceManifest = Manifest<Surface>;

/** Checks that a folder holds exactly the surfaces somebody is going to ask for. */
export function parseManifest<Name extends string>(
  json: unknown,
  names: readonly Name[],
): Manifest<Name> {
  const { size, surfaces } = manifestSchema.parse(json);
  const missing = names.filter((s) => !surfaces.some((m) => m.name === s));
  if (missing.length) throw new Error(`surfaces.json lacks ${missing.join(', ')}`);
  const strange = surfaces.filter((m) => !(names as readonly string[]).includes(m.name));
  if (strange.length) throw new Error(`nobody knows ${strange.map((m) => m.name).join(', ')}`);
  return { size, surfaces: surfaces as unknown as Manifest<Name>['surfaces'] };
}

export const parseSurfaces = (json: unknown): SurfaceManifest => parseManifest(json, SURFACES);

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

/** Downloads the city's surfaces (5.7 MB). */
export async function loadSurfaces(): Promise<{ skins: Skins; textures: SurfaceTextures }> {
  const { manifest, textures } = await loadPack('/city/surfaces/', SURFACES);
  return { skins: new Skins(manifest), textures };
}

/** Downloads a folder of surfaces and stacks them into two texture arrays. */
export async function loadPack<Name extends string>(
  baseUrl: string,
  names: readonly Name[],
): Promise<{ manifest: Manifest<Name>; textures: SurfaceTextures }> {
  const manifest = parseManifest(await (await fetch(`${baseUrl}surfaces.json`)).json(), names);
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
  for (const texture of [colour, relief]) {
    texture.needsUpdate = true;
    dropCopyOnceUploaded(texture);
  }
  return { manifest, textures: { colour, relief } };
}
