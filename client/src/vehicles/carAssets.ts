import type { MeshStandardNodeMaterial } from 'three/webgpu';
import type { NightGlow } from '../render/bakedColourMaterial';
import { uniform } from 'three/tsl';
import type { Mesh, Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { VehicleKind } from '@heist/shared';
import { CarModel, createCarMaterial, plain } from './CarModel';
import { MOTORBIKE, motorbikeTemplate } from './motorbike';

/** Which driving spec each car model uses (art → gameplay kind; the numbers live in VehicleSettings). */
export const CAR_KIND: Readonly<Record<string, VehicleKind>> = {
  NormalCar1: 'sedan',
  NormalCar2: 'sedan',
  Taxi: 'sedan',
  Cop: 'sedan',
  SportsCar: 'sports',
  SportsCar2: 'sports',
  SUV: 'suv',
  Motorbike: 'motorbike',
};

export interface CarAssets {
  readonly templates: ReadonlyMap<string, Object3D>;
  readonly material: MeshStandardNodeMaterial;
  /** 0 by day … 1 at night: lamps glow (set from the sky). */
  readonly nightGlow: NightGlow;
  /** The material for a car painted this colour (one per colour, shared by every car with it). */
  painted(color: number): MeshStandardNodeMaterial;
  create(id: string): CarModel;
  /** Burnt black: what is left after the fire. */
  readonly burnt: MeshStandardNodeMaterial;
}

/** Wraps loaded car templates (the children of the cars.glb scene) as a factory. Exported for tests. */
export function carAssetsFrom(scene: Object3D): CarAssets {
  // Once for every car that is drawn from it, driving or parked.
  scene.traverse((node) => {
    const mesh = node as Mesh;
    if (mesh.isMesh) mesh.geometry = plain(mesh.geometry);
  });
  const templates = new Map(scene.children.map((c) => [c.name, c] as const));
  const nightGlow = uniform(0);
  const material = createCarMaterial(nightGlow);
  const burnt = createCarMaterial(uniform(0));
  burnt.color.setHex(0x161616);
  // Built in code: the car file has no motorbike.
  if (!templates.has(MOTORBIKE)) templates.set(MOTORBIKE, motorbikeTemplate());
  const paints = new Map<number, MeshStandardNodeMaterial>();
  return {
    painted(color) {
      let paint = paints.get(color);
      if (!paint) {
        paint = createCarMaterial(nightGlow);
        paint.color.setHex(color);
        paints.set(color, paint);
      }
      return paint;
    },
    templates,
    burnt,
    material,
    nightGlow,
    create(id) {
      const template = templates.get(id);
      if (!template) throw new Error(`no car model ${id}`);
      return new CarModel(template, material);
    },
  };
}

/** Downloads the cars (~380 kB, seven models, one material). */
export async function loadCarAssets(baseUrl = '/vehicles/'): Promise<CarAssets> {
  const gltf = await new GLTFLoader().loadAsync(`${baseUrl}cars.glb`);
  return carAssetsFrom(gltf.scene);
}
