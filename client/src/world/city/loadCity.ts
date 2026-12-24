import { createCityMaterial, type CityMaterial } from './building/cityMaterial';
import { loadSurfaces } from './building/surfaces';
import { loadCityKit } from './CityKit';
import type { CityParts } from './CityRenderer';
import { setNightGlow } from './kitMaterials';

export interface LoadedCity extends CityParts {
  /** Lit windows by night: 0 (day) to 1, and the hour. */
  setNight(night: number, hour: number): void;
}

/** Downloads everything the city is drawn with. */
export async function loadCity(): Promise<LoadedCity> {
  const [kit, { skins, textures }] = await Promise.all([loadCityKit(), loadSurfaces()]);
  const city: CityMaterial = createCityMaterial(textures);
  return {
    kit,
    skins,
    material: city.material,
    setNight(night, hour) {
      setNightGlow(kit.materials, night, hour);
      setNightGlow(city, night, hour);
    },
  };
}
