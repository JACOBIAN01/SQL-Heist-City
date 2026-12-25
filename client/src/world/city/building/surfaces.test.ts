import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SRGBColorSpace } from 'three';
import { createCityMaterial } from './cityMaterial';
import { parseSurfaces, Skins, surfaceArray, SURFACES } from './surfaces';

const dir = join(__dirname, '../../../../public/city/surfaces');
const manifest = parseSurfaces(JSON.parse(readFileSync(join(dir, 'surfaces.json'), 'utf8')));

describe('surfaces', () => {
  it('has both pictures of every surface the city names', () => {
    for (const name of SURFACES) {
      expect(existsSync(join(dir, `${name}.webp`)), name).toBe(true);
      expect(existsSync(join(dir, `${name}-d.avif`)), name).toBe(true);
    }
  });

  it('refuses a file that lacks one', () => {
    const short = { version: 1, ...manifest, surfaces: manifest.surfaces.slice(1) };
    expect(() => parseSurfaces(short)).toThrow(/lacks/);
  });

  it('gives each surface its own layer and its real size', () => {
    const skins = new Skins(manifest);
    expect(new Set(SURFACES.map((s) => skins.skin(s).layer)).size).toBe(SURFACES.length);
    expect(skins.skin('paving', [1, 1, 1], 2).tile).toBeCloseTo(skins.skin('paving').tile * 2);
  });
});

describe('createCityMaterial', () => {
  it('reads colour as colour and relief as numbers, and shines at night', () => {
    const [colour, relief] = [surfaceArray(4, 2, true), surfaceArray(4, 2, false)];
    expect(colour.colorSpace).toBe(SRGBColorSpace);
    expect(relief.colorSpace).not.toBe(SRGBColorSpace);
    const { material, nightGlow } = createCityMaterial({ colour, relief });
    expect(material.emissiveNode).not.toBeNull();
    expect(material.normalNode).not.toBeNull();
    expect(nightGlow.value).toBe(0);
  });
});
