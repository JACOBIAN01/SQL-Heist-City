#!/usr/bin/env node
// Builds client/public/interior/furnishings.glb: scanned and modelled furniture by Poly Haven (CC0)
// for the banks. Every model becomes one node with one mesh per material, in metres, base at y = 0,
// centred, front facing +z; triangles nobody misses at arm's length go.
//   node build-furnishings.mjs <inbox dir> <out .glb>
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  flatten,
  join as joinMeshes,
  mergeDocuments,
  meshopt,
  prune,
  simplify,
  textureCompress,
  transformMesh,
  unpartition,
  weld,
} from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [inbox, out] = process.argv.slice(2);
if (!inbox || !out) throw new Error('usage: node build-furnishings.mjs <inbox dir> <out .glb>');

/** `keep`: share of the triangles; `size`: pixels of its pictures; `turn`: quarter turns to face +z. */
const MODELS = {
  sofa: { from: 'sofa_02', keep: 1, size: 1024 },
  sofaLarge: { from: 'sofa_03', keep: 0.8, size: 1024 },
  chair: { from: 'dining_chair_02', keep: 0.16, size: 1024 },
  plantTall: { from: 'potted_plant_01', keep: 0.06, error: 0.06, size: 1024 },
  plantLow: { from: 'potted_plant_02', keep: 0.16, size: 1024 },
  clock: { from: 'wall_clock', keep: 0.5, size: 512 },
  tallClock: { from: 'vintage_grandfather_clock_01', keep: 0.6, size: 1024 },
  camera: { from: 'security_camera_01', keep: 0.25, size: 512 },
  binder: { from: 'binder_notebook', keep: 0.2, size: 1024 },
  pens: { from: 'stationery_supplies', keep: 0.2, size: 512 },
  paintingWide: { from: 'fancy_picture_frame_01', keep: 1, size: 1024 },
  paintingTall: { from: 'fancy_picture_frame_02', keep: 0.18, size: 1024 },
  photograph: { from: 'hanging_picture_frame_02', keep: 1, size: 1024 },
  oval: { from: 'hanging_picture_frame_03', keep: 0.15, size: 1024 },
};

const headers = { 'User-Agent': 'asset-tool' };
async function download(url, file) {
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  const got = await fetch(url, { headers });
  if (!got.ok) throw new Error(`${url}: ${got.status}`);
  writeFileSync(file, Buffer.from(await got.arrayBuffer()));
}

/** A model with its pictures, in a folder of its own. */
async function fetchModel(from) {
  const listing = join(inbox, from, 'files.json');
  await download(`https://api.polyhaven.com/files/${from}`, listing);
  const { gltf } = JSON.parse(readFileSync(listing, 'utf8'));
  const { url, include } = gltf['1k'].gltf;
  const file = join(inbox, from, `${from}.gltf`);
  await Promise.all([
    download(url, file),
    ...Object.entries(include).map(([name, part]) => {
      if (name.includes('..')) throw new Error(`odd file name ${name}`);
      return download(part.url, join(inbox, from, name));
    }),
  ]);
  return file;
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const trianglesOf = (doc) =>
  doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce(
      (n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3,
      0,
    );

let all;
for (const [name, { from, keep, size, error = 0.02 }] of Object.entries(MODELS)) {
  const doc = await io.read(await fetchModel(from));
  const before = trianglesOf(doc);
  const root = doc.getRoot();
  root.listAnimations().forEach((a) => a.dispose());
  // No panes of glass or fringes: too much see-through drawing for what they show.
  for (const mesh of root.listMeshes())
    for (const part of mesh.listPrimitives())
      if (part.getMaterial()?.getAlphaMode() === 'BLEND') mesh.removePrimitive(part);
  await doc.transform(
    flatten(),
    dedup(),
    joinMeshes({ keepNamed: false }),
    weld(),
    ...(keep < 1
      ? [simplify({ simplifier: MeshoptSimplifier, ratio: keep, error, lockBorder: false })]
      : []),
    prune({ keepAttributes: false }),
    // The colours carry the look; relief and shine do with half the size.
    ...[
      [/baseColor/, size],
      [/normal|metallic/, size / 2],
    ].map(([slots, to]) =>
      textureCompress({
        encoder: sharp,
        targetFormat: 'webp',
        slots,
        resize: [to, to],
        quality: 84,
      }),
    ),
  );
  const [scene] = root.listScenes();
  const { min, max } = getBounds(scene);
  const move = [-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2];
  const whole = doc.createNode(name);
  for (const node of scene.listChildren()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    m[12] += move[0];
    m[13] += move[1];
    m[14] += move[2];
    transformMesh(mesh, m);
    const child = doc.createNode(`${name}-part`).setMesh(mesh);
    whole.addChild(child);
  }
  scene.listChildren().forEach((n) => n.dispose());
  scene.addChild(whole);
  console.log(
    name.padEnd(14),
    `${before} → ${Math.round(trianglesOf(doc))} triangles`,
    max.map((v, i) => (v - min[i]).toFixed(2)).join(' × '),
    `${whole.listChildren().length} parts`,
  );
  if (all) mergeDocuments(all, doc);
  else all = doc;
}
const [first, ...others] = all.getRoot().listScenes();
for (const s of others) {
  for (const n of s.listChildren()) first.addChild(n);
  s.dispose();
}
await all.transform(prune(), unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, all);
console.log(
  `${out}: ${(statSync(out).size / 1e6).toFixed(1)} MB, ${Math.round(trianglesOf(all))} triangles`,
);
