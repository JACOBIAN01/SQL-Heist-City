import { describe, expect, it } from 'vitest';
import { BankPictures, SURFACES, createBankMaterials } from './bankMaterials';
import { BANK_PICTURES, pictureOf, plainPictures } from './bankPictures';

describe('bank materials', () => {
  it('has a material for every surface, each from a picture that exists', () => {
    const materials = createBankMaterials();
    for (const [name, style] of Object.entries(SURFACES)) {
      expect(materials[name as keyof typeof SURFACES].name).toBe(`bank-${name}`);
      expect(BANK_PICTURES).toContain(style.picture);
    }
  });

  it('draws every photographed surface with one shader, each with its own numbers', () => {
    const materials = createBankMaterials();
    const names = Object.keys(SURFACES) as (keyof typeof SURFACES)[];
    expect(new Set(names.map((n) => materials[n].customProgramCacheKey())).size).toBe(1);
    expect(materials.gold.userData.make).toMatchObject({ y: 0, w: 1 });
    expect(materials.marble.userData.look).toMatchObject({
      z: 0.13,
      w: pictureOf('marbleBlack').layer,
    });
    expect(materials.walnut.userData.layer.x).toBe(pictureOf('walnut').layer);
  });

  it('shows plain colours until the photographs are there, then those', () => {
    const pictures = new BankPictures();
    expect(pictures.colour.value.image).toMatchObject({ width: 1, depth: BANK_PICTURES.length });
    const real = plainPictures();
    pictures.show(real);
    expect(pictures.colour.value).toBe(real.colour);
    expect(pictures.relief.value).toBe(real.relief);
  });

  it('knows each picture by its layer', () => {
    BANK_PICTURES.forEach((name, layer) => expect(pictureOf(name).layer).toBe(layer));
  });
});
