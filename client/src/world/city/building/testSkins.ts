import { SURFACES, Skins } from './surfaces';

/** The surfaces without their pictures, for tests. */
export const testSkins = (): Skins =>
  new Skins({
    version: 1,
    size: 4,
    surfaces: SURFACES.map((name) => ({ name, metres: 2, hash: '' })),
  });
