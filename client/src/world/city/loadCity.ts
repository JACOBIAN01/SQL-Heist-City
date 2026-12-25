import { createCityMaterial, type CityMaterial } from './building/cityMaterial';
import { loadSurfaces, type SurfaceTextures } from './building/surfaces';
import type { CityParts } from './CityRenderer';
import { roomsAwake } from './windowRooms';

export interface LoadedCity extends CityParts {
  /** Photographs of everything the city and the land are made of. */
  readonly surfaces: SurfaceTextures;
  /** Lit windows by night: 0 (day) to 1, and the hour. */
  setNight(night: number, hour: number): void;
}

/** Downloads everything the city is drawn with. */
export async function loadCity(): Promise<LoadedCity> {
  const { skins, textures } = await loadSurfaces();
  const city: CityMaterial = createCityMaterial(textures);
  return {
    skins,
    surfaces: textures,
    material: city.material,
    setNight(night, hour) {
      city.awake.value = roomsAwake(hour);
      city.nightGlow.value = Math.min(1, Math.max(0, night));
    },
  };
}
