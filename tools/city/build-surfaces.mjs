// Packs the photographed surfaces the city is built from (Phase 58).
// Usage: node build-surfaces.mjs <inbox dir> <out dir>
//   downloads what is missing from Poly Haven (CC0) into <inbox dir>, 1K each.
//
// Per surface two pictures of 1024 px:
//   <name>.webp    the colour, darkened in its hollows. Surfaces that get painted (`grey`) are
//                  stored without a colour of their own, evened out to the same brightness.
//   <name>-d.avif  how it is tipped (red, green: the normal's x and y) and how rough it is (blue).
//                  AVIF because it can keep colour at full resolution; WebP blurs it.
// surfaces.json: the layers in order, and how many metres one picture covers.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import sharp from 'sharp';

const SIZE = 1024;
/** Poly Haven's name; `grey` for what gets painted; `bright` for how light it should be on average;
 * `fade` for how much of its colour to take out (0 … 1). */
const SURFACES = {
  brickRed: { from: 'red_brick', bright: 0.17 },
  brickBrown: { from: 'brick_wall_09', bright: 0.22 },
  brickDark: { from: 'red_brick_03', bright: 0.1 },
  brickPainted: { from: 'painted_brick', grey: true },
  limestone: { from: 'marble_01', bright: 0.42, fade: 0.55 },
  granite: { from: 'granite_tile', bright: 0.12 },
  concrete: { from: 'concrete_wall_008', bright: 0.3, fade: 0.6 },
  concreteOld: { from: 'concrete_wall_007', bright: 0.24, fade: 0.5 },
  stucco: { from: 'white_stucco', grey: true },
  plaster: { from: 'painted_plaster_wall', grey: true },
  corrugated: { from: 'corrugated_iron', grey: true },
  metal: { from: 'blue_metal_plate', grey: true },
  shutter: { from: 'painted_metal_shutter', grey: true },
  planks: { from: 'weathered_planks', bright: 0.16 },
  felt: { from: 'bitumen', bright: 0.07 },
  gravel: { from: 'gravel_concrete', bright: 0.2, fade: 0.5 },
  asphalt: { from: 'asphalt_02', bright: 0.075 },
  asphaltFine: { from: 'asphalt_04', bright: 0.085 },
  paving: { from: 'concrete_pavement', bright: 0.24 },
  pavers: { from: 'pavement_03', bright: 0.17 },
  turf: { from: 'aerial_grass_rock', bright: 0.12 },
  earth: { from: 'grass_path_2', bright: 0.15 },
  sand: { from: 'sand_01', bright: 0.4, fade: 0.25 },
  rock: { from: 'rock_face_03', bright: 0.2, fade: 0.45 },
};
/** The brightness (as light, 0 … 1) that painted surfaces have on average. */
const GREY = 0.6;

const [inbox, out] = process.argv.slice(2);
if (!inbox || !out) throw new Error('usage: node build-surfaces.mjs <inbox dir> <out dir>');
mkdirSync(inbox, { recursive: true });
mkdirSync(out, { recursive: true });

const linear = (v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const srgb = (v) =>
  255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);

const json = async (url) =>
  (await fetch(url, { headers: { 'User-Agent': 'texture-pack' } })).json();
/** Some have their hollows and roughness in pictures of their own: `arm` puts them together. */
async function picture(from, map) {
  const file = join(inbox, `${from}-${map}.jpg`);
  if (!existsSync(file)) {
    const files = await json(`https://api.polyhaven.com/files/${from}`);
    if (!files[map]) {
      const [ao, rough] = await Promise.all([
        files.AO ? picture(from, 'AO') : Buffer.alloc(SIZE * SIZE * 3, 255),
        picture(from, 'Rough'),
      ]);
      return ao.map((v, i) => (i % 3 === 1 ? rough[i] : v));
    }
    const { url } = files[map]['1k'].jpg;
    const got = await fetch(url, { headers: { 'User-Agent': 'texture-pack' } });
    if (!got.ok) throw new Error(`${url}: ${got.status}`);
    writeFileSync(file, Buffer.from(await got.arrayBuffer()));
  }
  const { data } = await sharp(readFileSync(file))
    .resize(SIZE, SIZE, { fit: 'fill' })
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  return data;
}

async function pack([name, { from, grey = false, bright = GREY, fade = grey ? 1 : 0 }]) {
  const [info, colour, arm, normal] = await Promise.all([
    json(`https://api.polyhaven.com/info/${from}`),
    picture(from, 'Diffuse'),
    picture(from, 'arm'),
    picture(from, 'nor_gl'),
  ]);
  const n = SIZE * SIZE;
  const light = new Float32Array(n * 3);
  let mean = 0;
  for (let i = 0; i < n; i++) {
    const own = [0, 1, 2].map((c) => linear(colour[i * 3 + c]));
    const plain = own[0] * 0.21 + own[1] * 0.72 + own[2] * 0.07;
    const rgb = own.map((v) => v + (plain - v) * fade);
    const hollow = 0.45 + 0.55 * (arm[i * 3] / 255);
    rgb.forEach((v, c) => {
      light[i * 3 + c] = v * hollow;
      mean += (v * hollow * [0.21, 0.72, 0.07][c]) / n;
    });
  }
  const painted = Buffer.alloc(n * 3);
  for (let i = 0; i < n * 3; i++) painted[i] = Math.min(255, srgb((light[i] / mean) * bright));
  const detail = Buffer.alloc(n * 3);
  for (let i = 0; i < n; i++) {
    detail[i * 3] = normal[i * 3];
    detail[i * 3 + 1] = normal[i * 3 + 1];
    detail[i * 3 + 2] = arm[i * 3 + 1];
  }
  const raw = { raw: { width: SIZE, height: SIZE, channels: 3 } };
  const files = [
    await sharp(painted, raw).webp({ quality: 82, effort: 6 }).toBuffer(),
    await sharp(detail, raw).avif({ quality: 62, chromaSubsampling: '4:4:4' }).toBuffer(),
  ];
  writeFileSync(join(out, `${name}.webp`), files[0]);
  writeFileSync(join(out, `${name}-d.avif`), files[1]);
  // Their measure is in millimetres.
  const metres = Math.round(info.dimensions?.[0] ?? 2000) / 1000;
  const hash = createHash('sha256').update(files[0]).update(files[1]).digest('hex').slice(0, 8);
  console.log(name.padEnd(13), `${metres} m`, files.map((f) => `${f.length >> 10} kB`).join(' + '));
  return { name, metres, hash };
}

const surfaces = [];
const list = Object.entries(SURFACES);
for (let i = 0; i < list.length; i += 4)
  surfaces.push(...(await Promise.all(list.slice(i, i + 4).map(pack))));
writeFileSync(
  join(out, 'surfaces.json'),
  `${JSON.stringify({ version: 1, size: SIZE, surfaces }, null, 2)}\n`,
);
