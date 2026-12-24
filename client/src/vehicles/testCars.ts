import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DataArrayTexture } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { carArt, carAssetsFrom, type CarAssets, type CarList } from './carAssets';

export const CAR_FILES = join(__dirname, '../../public/vehicles/');
export const carList = (): CarList =>
  (JSON.parse(readFileSync(`${CAR_FILES}cars.json`, 'utf8')) as { cars: CarList }).cars;

/** For tests: the real cars from disk, without their pictures. */
export async function testCars(only?: readonly string[]): Promise<CarAssets> {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const arts = await Promise.all(
    Object.entries(carList())
      .filter(([model]) => only?.includes(model) ?? true)
      .map(async ([model, about], layer) => {
        const file = readFileSync(`${CAR_FILES}${model}.glb`);
        const data = new ArrayBuffer(file.byteLength);
        new Uint8Array(data).set(file);
        return carArt(model, layer, (await loader.parseAsync(data, '')).scene, about);
      }),
  );
  const picture = () => new DataArrayTexture(new Uint8Array(4), 1, 1, 1);
  return carAssetsFrom(arts, picture(), picture());
}
