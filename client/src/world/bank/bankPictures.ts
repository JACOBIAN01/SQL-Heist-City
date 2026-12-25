import { loadPack, surfaceArray, type SurfaceTextures } from '../city/building/surfaces';

/**
 * The photographs the insides of the banks are built from (tools/city/build-surfaces.mjs), in the
 * order of their layers, each with its average colour for the time before it has arrived. White
 * ones are painted by whoever uses them.
 */
const PICTURES = {
  marbleWhite: { metres: 1.6, colour: 0xcbcdd1 },
  marbleCream: { metres: 1.6, colour: 0xd0c3b1 },
  marbleGreen: { metres: 1.6, colour: 0x252c2a },
  marbleBlack: { metres: 1.4, colour: 0x2c2c2c },
  travertine: { metres: 1.2, colour: 0xc8b9a5 },
  granite: { metres: 1.2, colour: 0xc8c8c8 },
  parquet: { metres: 3.4, colour: 0x8a6848 },
  rosewood: { metres: 2.43, colour: 0x78432c },
  walnut: { metres: 1, colour: 0x846d5c },
  carpet: { metres: 0.7, colour: 0xc8c8c8 },
  brushed: { metres: 0.8, colour: 0xcbcbcb },
  leather: { metres: 0.4, colour: 0xc8c8c8 },
  plaster: { metres: 2, colour: 0xcbcbcb },
} as const;
export type BankPicture = keyof typeof PICTURES;
export const BANK_PICTURES = Object.keys(PICTURES) as BankPicture[];

/** Which layer a picture is, how many metres one repeat of it covers, and its average colour. */
export const pictureOf = (
  name: BankPicture,
): { layer: number; metres: number; colour: number } => ({
  layer: BANK_PICTURES.indexOf(name),
  metres: PICTURES[name].metres,
  colour: PICTURES[name].colour,
});

/** One dot per picture: its average colour, lying flat and half rough. */
export function plainPictures(): SurfaceTextures {
  const colour = surfaceArray(1, BANK_PICTURES.length, true);
  const relief = surfaceArray(1, BANK_PICTURES.length, false);
  BANK_PICTURES.forEach((name, i) => {
    const c = PICTURES[name].colour;
    (colour.image.data as Uint8Array).set([c >> 16, (c >> 8) & 255, c & 255, 255], i * 4);
    (relief.image.data as Uint8Array).set([128, 128, 90, 255], i * 4);
  });
  colour.needsUpdate = true;
  relief.needsUpdate = true;
  return { colour, relief };
}

/** Downloads them (3.7 MB), after play has started. */
export async function loadBankPictures(): Promise<SurfaceTextures> {
  const { manifest, textures } = await loadPack('/interior/surfaces/', BANK_PICTURES);
  if (manifest.surfaces.some(({ name }, layer) => name !== BANK_PICTURES[layer]))
    throw new Error('the pictures of the banks are not in the order of their layers');
  return textures;
}
