import {
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  type Mesh,
  type Object3D,
} from 'three';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { VehicleKind } from '@heist/shared';
import { dropCopyOnceUploaded } from '../render/dropCopy';
import { CarModel, plain, type CarArt } from './CarModel';
import { createCarMaterial } from './carMaterial';

/** Which driving spec each car model uses (art → gameplay kind; the numbers live in VehicleSettings). */
export const CAR_KIND: Readonly<Record<string, VehicleKind>> = {
  Sedan: 'sedan',
  Hatchback: 'sedan',
  Taxi: 'sedan',
  Cop: 'sedan',
  Saloon: 'sedan',
  Estate: 'sedan',
  Family: 'sedan',
  Limousine: 'sedan',
  Supercar: 'sports',
  Muscle: 'sports',
  Coupe: 'sports',
  Racer: 'sports',
  Hypercar: 'sports',
  SUV: 'suv',
  LuxurySUV: 'suv',
  Pickup: 'suv',
  Van: 'suv',
  Minivan: 'suv',
  Offroader: 'suv',
  Motorbike: 'motorbike',
};

/** What most people drive: whites, greys and blacks, now and then a colour. */
const EVERYDAY = [
  0xe8e9ea, 0x1a1b1e, 0x9da2a8, 0x5b6067, 0xdcdedf, 0x24364f, 0x7c1c1f, 0x2e2f33, 0xb9b4a6,
  0x24443a, 0x3f6187, 0x6e665b,
] as const;
/** The colours a model is sold in, where they are not {@link EVERYDAY}. */
const SOLD_IN: Readonly<Record<string, readonly number[]>> = {
  Supercar: [0xb3121a],
  Muscle: [0x1d3b2c, 0x8f1a1c, 0x14161a, 0x1c3a63, 0xc4611c],
  Coupe: [0xc9481f, 0x22252a, 0xb8bcc0, 0x173a6b],
  Racer: [0xe0a312, 0xe9eaeb, 0x2a7a3b],
  Hypercar: [0x1d6b3e, 0x3a1d63, 0xd8dadd, 0x15171b],
  Van: [0xe6e7e8, 0xe6e7e8, 0xe6e7e8, 0x2a3442, 0xa8a49a],
  Motorbike: [0xa81c18, 0x17191c, 0x1d4a86],
};

/** One car of `cars.json`. */
interface CarFile {
  readonly cabin: readonly number[];
  readonly radius: number;
  readonly hash: string;
}
export type CarList = Readonly<Record<string, CarFile>>;

/** The size of the pictures (tools/city/build-real-cars.mjs): a colour, and below it two details. */
export const COLOUR = 1024;
export const DETAIL = 512;

export interface CarAssets {
  readonly art: ReadonlyMap<string, CarArt>;
  readonly material: MeshStandardNodeMaterial;
  /** `id` tells two cars of a kind apart: it picks their colour. */
  create(model: string, id?: number): CarModel;
}

/** What a car's file holds, with plain numbers every graphics chip reads. Exported for tests. */
export function carArt(model: string, layer: number, scene: Object3D, about: CarFile): CarArt {
  const parts = new Map<string, { geometry: Mesh['geometry']; at: Object3D }>();
  for (const at of scene.children) {
    at.updateMatrixWorld(true);
    const undo = at.matrixWorld.clone().invert();
    at.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      const geometry = plain(mesh.geometry).applyMatrix4(undo.clone().multiply(mesh.matrixWorld));
      parts.set(at.name, { geometry, at });
    });
  }
  return {
    id: model,
    layer,
    parts,
    radius: about.radius,
    cabin: about.cabin,
    paints: SOLD_IN[model] ?? EVERYDAY,
  };
}

/** Cars from what was loaded. Exported for tests. */
export function carAssetsFrom(
  arts: readonly CarArt[],
  colours: DataArrayTexture,
  details: DataArrayTexture,
): CarAssets {
  const art = new Map(arts.map((a) => [a.id, a] as const));
  const material = createCarMaterial(colours, details);
  return {
    art,
    material,
    create(model, id = 0) {
      const found = art.get(model);
      if (!found) throw new Error(`no car model ${model}`);
      return new CarModel(found, material, id);
    },
  };
}

function layered(size: number, count: number): DataArrayTexture {
  const texture = new DataArrayTexture(new Uint8Array(size * size * 4 * count), size, size, count);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  return texture;
}

/** Empty textures for so many cars. Exported for tests. */
export function carTextures(count: number): [colours: DataArrayTexture, details: DataArrayTexture] {
  const colours = layered(COLOUR, count);
  colours.colorSpace = SRGBColorSpace;
  return [colours, layered(DETAIL, count * 2)];
}

/** Puts a car's picture in its layers. */
async function unpack(
  url: string,
  layer: number,
  colours: DataArrayTexture,
  details: DataArrayTexture,
): Promise<void> {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob(), {
    colorSpaceConversion: 'none',
  });
  const canvas = new OffscreenCanvas(COLOUR, COLOUR + DETAIL);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('no canvas to unpack a car');
  pen.drawImage(bitmap, 0, 0);
  bitmap.close();
  const put = (into: DataArrayTexture, at: number, x: number, y: number, size: number) =>
    (into.image.data as Uint8Array).set(
      pen.getImageData(x, y, size, size).data,
      at * size * size * 4,
    );
  put(colours, layer, 0, 0, COLOUR);
  put(details, layer * 2, 0, COLOUR, DETAIL);
  put(details, layer * 2 + 1, DETAIL, COLOUR, DETAIL);
}

/** Downloads the cars (~8.5 MB, twenty models, one material). */
export async function loadCarAssets(baseUrl = '/vehicles/'): Promise<CarAssets> {
  const { cars } = (await (await fetch(`${baseUrl}cars.json`)).json()) as { cars: CarList };
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const list = Object.entries(cars);
  const [colours, details] = carTextures(list.length);
  const arts = await Promise.all(
    list.map(async ([model, about], layer) => {
      const [file] = await Promise.all([
        loader.loadAsync(`${baseUrl}${model}.glb?v=${about.hash}`),
        unpack(`${baseUrl}${model}.webp?v=${about.hash}`, layer, colours, details),
      ]);
      return carArt(model, layer, file.scene, about);
    }),
  );
  for (const texture of [colours, details]) {
    texture.needsUpdate = true;
    dropCopyOnceUploaded(texture);
  }
  return carAssetsFrom(arts, colours, details);
}
