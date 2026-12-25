#!/usr/bin/env node
// Builds client/public/guns/guns.glb: the pistol and the sniper rifle, from two scanned guns by
// Poly Haven (CC0). Loose parts that never move are made one, triangles nobody sees at arm's
// length go, and each gun is laid the way the game holds it: grip at the origin, barrel along −z.
//   node build-guns.mjs --src <folder with service_pistol/ and bolt_action_rifle_7_62/> --out <file>
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix4, Quaternion, Vector3 } from 'three';

const { values } = parseArgs({ options: { src: { type: 'string' }, out: { type: 'string' } } });
if (!values.src || !values.out) throw new Error('--src and --out are needed');

/** `grip` is where the hand closes, in the scan's own space (barrel along +x). */
const GUNS = [
  {
    name: 'pistol',
    file: 'service_pistol',
    parts: ['pistol_a', 'slide_a', 'magazine_loaded', 'hammer_a', 'trigger_a'],
    // The magazine lies beside the gun in the scan; it goes back where it belongs.
    at: { magazine_loaded: [-0.0205, 0.0035, 0] },
    grip: [-0.012, 0.012, 0],
    triangles: 5200,
    size: 1024,
  },
  {
    name: 'sniper',
    file: 'bolt_action_rifle_7_62',
    parts: ['scope', 'wrap', '', 'bolt_a', 'trigger'],
    grip: [-0.345, -0.035, 0],
    triangles: 9000,
    size: 1024,
  },
];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const out = new Document();
out.createExtension(EXTTextureWebP).setRequired(true);
const buffer = out.createBuffer();
const scene = out.createScene('guns');
const toGame = new Matrix4().makeRotationY(Math.PI / 2);
await MeshoptSimplifier.ready;

for (const gun of GUNS) {
  const from = await io.read(join(values.src, gun.file, `${gun.file}.gltf`));
  const byMaterial = new Map();
  for (const part of gun.parts) {
    const name = [gun.file, part].filter(Boolean).join('_');
    const node = from
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === name);
    if (!node) throw new Error(`${name} is not in the scan`);
    const move = new Matrix4()
      .makeTranslation(...gun.grip.map((v) => -v))
      .multiply(
        new Matrix4().compose(
          new Vector3(...(gun.at?.[part] ?? node.getTranslation())),
          new Quaternion(...node.getRotation()),
          new Vector3(...node.getScale()),
        ),
      )
      .premultiply(toGame);
    for (const prim of node.getMesh().listPrimitives()) {
      const material = prim.getMaterial();
      const all = byMaterial.get(material) ?? { at: [], normal: [], uv: [], index: [] };
      byMaterial.set(material, all);
      const base = all.at.length / 3;
      const p = prim.getAttribute('POSITION').getArray();
      const n = prim.getAttribute('NORMAL').getArray();
      const v = new Vector3();
      for (let i = 0; i < p.length; i += 3) {
        all.at.push(...v.fromArray(p, i).applyMatrix4(move).toArray());
        all.normal.push(...v.fromArray(n, i).transformDirection(move).toArray());
      }
      all.uv.push(...prim.getAttribute('TEXCOORD_0').getArray());
      for (const i of prim.getIndices().getArray()) all.index.push(i + base);
    }
  }
  const mesh = out.createMesh(gun.name);
  const total = [...byMaterial.values()].reduce((n, a) => n + a.index.length / 3, 0);
  let kept = 0;
  for (const [material, all] of byMaterial) {
    const accessor = (type, array) =>
      out.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const prim = out
      .createPrimitive()
      .setAttribute('POSITION', accessor('VEC3', new Float32Array(all.at)))
      .setAttribute('NORMAL', accessor('VEC3', new Float32Array(all.normal)))
      .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(all.uv)))
      .setIndices(accessor('SCALAR', new Uint32Array(all.index)))
      .setMaterial(await copyMaterial(material, gun));
    mesh.addPrimitive(prim);
    simplifyPrimitive(prim, {
      simplifier: MeshoptSimplifier,
      ratio: Math.min(1, gun.triangles / total),
      error: 0.004,
    });
    kept += prim.getIndices().getCount() / 3;
  }
  scene.addChild(out.createNode(gun.name).setMesh(mesh));
  console.log(gun.name, total, '→', kept, 'triangles,', byMaterial.size, 'materials');
}
await out.transform(weld());

async function copyMaterial(material, gun) {
  const make = async (texture, quality) => {
    if (!texture) return null;
    const image = await sharp(texture.getImage())
      .resize(/accesor/.test(texture.getName()) ? gun.size / 2 : gun.size)
      .webp({ quality, effort: 6, smartSubsample: true })
      .toBuffer();
    return out.createTexture(texture.getName()).setMimeType('image/webp').setImage(image);
  };
  const arm = await make(material.getMetallicRoughnessTexture(), 82);
  return out
    .createMaterial(material.getName())
    .setBaseColorTexture(await make(material.getBaseColorTexture(), 82))
    .setNormalTexture(await make(material.getNormalTexture(), 76))
    .setMetallicRoughnessTexture(arm)
    .setMetallicFactor(arm ? 1 : material.getMetallicFactor())
    .setRoughnessFactor(arm ? 1 : material.getRoughnessFactor())
    .setBaseColorFactor(material.getBaseColorFactor());
}

await io.write(values.out, out);
console.log(`${(statSync(values.out).size / 1024).toFixed(0)} kB`);
