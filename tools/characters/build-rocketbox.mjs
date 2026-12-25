import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, prune, simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { fitSkeleton, ourBone, readFbx, readSkeleton } from './rocketbox.mjs';

// usage: node build-rocketbox.mjs <folder with the .fbx and .tga files> <name> <skeleton.glb> <out.glb> [--no-strands] [--street | --fine]
// --no-strands leaves out the loose hair: on an afro its cards cut dark lines into a cap that is fine without.
// --street makes a passer-by: no loose hair, and hands without joints, half closed as hands hang.
// --fine keeps every triangle and most of the texture: what a player is seen in once play has started.
const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
const [folder, name, skeletonFile, outFile] = process.argv
  .slice(2)
  .filter((a) => !a.startsWith('--'));
if (!outFile)
  throw new Error(
    'usage: build-rocketbox.mjs <folder> <name> <skeleton.glb> <out.glb> [--no-strands] [--street | --fine]',
  );
const street = flags.includes('--street');
const noStrands = street || flags.includes('--no-strands');
const fine = flags.includes('--fine');
const TRIANGLES = fine ? Infinity : street ? 6000 : 5000;
const FAR_TRIANGLES = 1500;
/** Texture sides: clothes fill the screen when a player is close, skin shading does not need as much. */
const COLOUR_SIZE = fine ? 2048 : 1024;
const HEAD_SIZE = fine ? 1024 : 512;
const NORMAL_SIZE = fine ? 1024 : 512;
/** What shines: buckles, lips, leather. The coarse one is there so that the finer finds its place. */
const SHINE_SIZE = fine ? 512 : 128;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const reference = readSkeleton(await io.read(skeletonFile));
const scene = readFbx(join(folder, `${name}.fbx`));
let skinned;
scene.traverse((node) => {
  if (node.isSkinnedMesh) skinned = node;
});
const { geometry, skeleton } = skinned;

// 1. Joints, where the mesh was bound to them (cm → m). The mesh is stored lying down (3ds Max
// is z-up) and the file's pose stands it up; that has to be one turn, the same for every bone.
const CM = 0.01;
const standing = skeleton.bones.map((bone, i) =>
  new Matrix4().multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[i]),
);
const upright = standing[0].clone().multiply(skinned.bindMatrix);
for (const [i, m] of standing.entries())
  if (m.elements.some((e, k) => Math.abs(e - standing[0].elements[k]) > 0.05))
    throw new Error(`${skeleton.bones[i].name} is not in the pose the mesh was bound in`);
const joints = new Map();
for (const bone of skeleton.bones) {
  const ours = ourBone(bone.name);
  if (ours)
    joints.set(ours, {
      at: new Vector3().setFromMatrixPosition(bone.matrixWorld).multiplyScalar(CM),
    });
}

// 2. Clips move the hips up and down in our man's metres. Building the body at his hip height under
// a root that scales it back keeps the feet on the ground without touching the clips.
const hipOf = (bones) => bones.get('thigh_l').at.y;
const scale = hipOf(joints) / hipOf(reference);
for (const joint of joints.values()) joint.at.divideScalar(scale);
const hips = (bones) =>
  bones.get('thigh_l').at.clone().add(bones.get('thigh_r').at).multiplyScalar(0.5);
joints.get('pelvis').at.copy(hips(joints)).add(reference.get('pelvis').at).sub(hips(reference));
const fitted = fitSkeleton(reference, joints);

// 3. Skeleton nodes and inverse bind matrices.
const doc = new Document();
const buffer = doc.createBuffer();
const nodes = new Map();
const gltfScene = doc.createScene(name);
const isFinger = (bone) => /^(thumb|index|middle|ring|pinky)_/.test(bone);
/** A passer-by's hand is one piece: far fewer joints to work out for every one of a crowd. */
const order = [...fitted.values()].filter((bone) => !street || !isFinger(bone.name));
const inverses = [];
for (const bone of order) {
  const node = doc.createNode(bone.name === 'head' ? 'Head' : bone.name);
  nodes.set(bone.name, node);
  const world = new Matrix4().compose(bone.at, bone.turn, new Vector3(1, 1, 1));
  const parent = fitted.get(bone.parent);
  const local = parent
    ? new Matrix4()
        .compose(parent.at, parent.turn, new Vector3(1, 1, 1))
        .invert()
        .multiply(world)
    : world.clone();
  const [t, r] = [new Vector3(), new Quaternion()];
  local.decompose(t, r, new Vector3());
  node.setTranslation(t.toArray()).setRotation(r.toArray());
  if (parent) nodes.get(bone.parent).addChild(node);
  else gltfScene.addChild(node.setScale([scale, scale, scale]));
  inverses.push(...world.clone().invert().toArray());
}
const skin = doc
  .createSkin(name)
  .setInverseBindMatrices(
    doc.createAccessor().setType('MAT4').setArray(new Float32Array(inverses)).setBuffer(buffer),
  );
for (const bone of order) skin.addJoint(nodes.get(bone.name));
const jointIndex = new Map(order.map((bone, i) => [bone.name, i]));

/**
 * How each finger joint of a passer-by moves the skin while they are being built: hands rest open and
 * flat, and hang half closed. Turned about the axis that points across the knuckles.
 */
const CURL = { thumb: 0.12, index: 0.3, middle: 0.38, ring: 0.44, pinky: 0.5 };
const curled = new Map();
if (street)
  for (const side of ['_l', '_r']) {
    const at = (bone) => fitted.get(bone + side).at;
    const across = at('index_01').clone().sub(at('pinky_01')).normalize();
    const along = at('middle_01').clone().sub(at('hand')).normalize();
    const palm = new Vector3().crossVectors(across, along);
    // The thumb lies on the palm's side: fingers close toward it.
    if (palm.dot(at('thumb_03').clone().sub(at('middle_01'))) < 0) across.negate();
    for (const [finger, angle] of Object.entries(CURL)) {
      let m = new Matrix4();
      for (const joint of ['_01', '_02', '_03']) {
        const p = at(finger + joint);
        m = m
          .clone()
          .multiply(new Matrix4().makeTranslation(p))
          .multiply(new Matrix4().makeRotationAxis(across, angle))
          .multiply(new Matrix4().makeTranslation(p.clone().negate()));
        curled.set(finger + joint + side, m);
      }
    }
  }

// The face's bones are not ours: their share of a vertex goes to the bone above them.
const slot = skeleton.bones.map((bone) => {
  for (let b = bone; b; b = b.parent) {
    const ours = b.isBone && ourBone(b.name);
    if (jointIndex.has(ours)) return jointIndex.get(ours);
  }
  return jointIndex.get('pelvis');
});

// 4. Vertices, one primitive per material.
const { position, normal, uv, skinIndex, skinWeight } = geometry.attributes;
const materials = [skinned.material].flat();
const groups = geometry.groups.length
  ? geometry.groups
  : [{ start: 0, count: position.count, materialIndex: 0 }];

const readTga = (file) => {
  const bytes = readFileSync(file);
  const image = new TGALoader().parse(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  );
  return sharp(Buffer.from(image.data), {
    raw: { width: image.width, height: image.height, channels: 4 },
  });
};
const texture = async (file, size, quality, seeThrough = false) => {
  const image = readTga(join(folder, file));
  return doc
    .createTexture(file.replace('.tga', ''))
    .setMimeType('image/webp')
    .setImage(
      await (seeThrough ? image : image.removeAlpha())
        .resize(size, size, { kernel: 'lanczos3' })
        .webp({ quality, effort: 6, smartSubsample: true })
        .toBuffer(),
    );
};
/** Rocketbox says how much each spot shines; the game wants how rough it is (in green). */
const shine = async (material, dull) => {
  const data = await readTga(join(folder, `${material}_specular.tga`))
    .removeAlpha()
    .resize(SHINE_SIZE, SHINE_SIZE, { kernel: 'lanczos3' })
    .raw()
    .toBuffer();
  for (let i = 0; i < data.length; i += 3) {
    const gloss = Math.max(data[i], data[i + 1], data[i + 2]) / 255;
    const rough = Math.max(0.22, dull + 0.05 - gloss * 1.5);
    data.set([0, Math.round(rough * 255), 0], i);
  }
  return doc
    .createTexture(`${material}_rough`)
    .setMimeType('image/webp')
    .setImage(
      await sharp(data, { raw: { width: SHINE_SIZE, height: SHINE_SIZE, channels: 3 } })
        .webp({ quality: 85, effort: 6 })
        .toBuffer(),
    );
};
/**
 * The materials a person can have. Strands of hair, beard edges and lashes are flat cards cut out by
 * their texture: seen from both sides, too fine to simplify, and not worth drawing far away.
 */
const KINDS = {
  body: { size: COLOUR_SIZE, roughness: 0.85 },
  head: { size: HEAD_SIZE, roughness: 0.65 },
  helmet: { size: HEAD_SIZE / 2, roughness: 0.6 },
  equipment: { size: HEAD_SIZE, roughness: 0.75 },
  /** The gun in an officer's holster; the one in the hand is ours. */
  pistol: { size: HEAD_SIZE / 4, roughness: 0.6 },
  opacity: { size: HEAD_SIZE, roughness: 0.75, strands: true },
};
/**
 * A passer-by has face and clothes on one sheet: 1024² of clothes and beside them 512² of face.
 * Why: four pictures a person are more than some graphics cards take beside the city's own.
 */
const SHEET = { body: [0, 0, 2 / 3, 1], head: [2 / 3, 0, 1 / 3, 1 / 2] };
const sheets = new Map();
async function sheet(sort, width, height, quality) {
  const parts = await Promise.all(
    Object.entries(SHEET).map(async ([kind, [x, y, w, h]]) => {
      const from = materials.find((m) => kindOf(m) === kind);
      return {
        input: await readTga(join(folder, `${from.name}_${sort}.tga`))
          .removeAlpha()
          .resize(Math.round(w * width), Math.round(h * height), {
            kernel: 'lanczos3',
            fit: 'fill',
          })
          .png()
          .toBuffer(),
        left: Math.round(x * width),
        top: Math.round(y * height),
      };
    }),
  );
  const background = sort === 'normal' ? { r: 128, g: 128, b: 255 } : { r: 90, g: 80, b: 75 };
  return doc
    .createTexture(`${name}_${sort}`)
    .setMimeType('image/webp')
    .setImage(
      await sharp({ create: { width, height, channels: 3, background } })
        .composite(parts)
        .webp({ quality, effort: 6, smartSubsample: true })
        .toBuffer(),
    );
}

const kindOf = (material) =>
  new RegExp(`_(${Object.keys(KINDS).join('|')})`).exec(material.name)[1];
doc.createExtension(EXTTextureWebP).setRequired(true);

/**
 * Writes the colour (linear) of what is worn on top into the material: the largest piece of cloth that
 * hangs on spine and arms. The game dyes what looks like it, and so leaves skin, the shirt under a
 * jacket and buckles alone.
 */
async function noteGarment({ prim }) {
  const index = prim.getIndices();
  const [at, uvs, jnt, wgt] = ['POSITION', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].map((name) =>
    prim.getAttribute(name),
  );
  const parent = Uint32Array.from({ length: at.getCount() }, (_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let i = 0; i < index.getCount(); i += 3)
    for (const k of [1, 2]) parent[find(index.getScalar(i + k))] = find(index.getScalar(i));
  const pieces = new Map();
  for (let i = 0; i < at.getCount(); i++) {
    const piece = pieces.get(find(i)) ?? { vertices: [], top: 0 };
    pieces.set(find(i), piece);
    piece.vertices.push(i);
    const weights = wgt.getElement(i, []);
    jnt.getElement(i, []).forEach((j, k) => {
      if (/^(spine|clavicle|upperarm|lowerarm)_/.test(order[j].name)) piece.top += weights[k];
    });
  }
  const [garment] = [...pieces.values()]
    .filter((p) => p.top > p.vertices.length / 2)
    .sort((a, b) => b.vertices.length - a.vertices.length);
  if (!garment) return;
  const look = prim.getMaterial();
  const { data, info } = await sharp(Buffer.from(look.getBaseColorTexture().getImage()))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const colour = new Vector3();
  for (const i of garment.vertices) {
    const [x, y] = uvs
      .getElement(i, [])
      .map((t, k) => Math.floor((((t % 1) + 1) % 1) * [info.width, info.height][k]));
    const linear = [0, 1, 2].map((c) => (data[(y * info.width + x) * 3 + c] / 255) ** 2.2);
    colour.add(v.fromArray(linear));
  }
  const garmentColour = colour.divideScalar(garment.vertices.length).toArray();
  look.setExtras({ garment: garmentColour.map((c) => Number(c.toFixed(4))) });
}

await MeshoptSimplifier.ready;
/** One mesh each: three.js renames the parts of a shared one, and the game goes by the `_LOD` name. */
const parts = [];
const v = new Vector3();
const STAYS = new Matrix4();
const closed = new Matrix4();
const curlOf = skeleton.bones.map((bone) => curled.get(ourBone(bone.name)));
let [full, near, distant] = [0, 0, 0];
for (const [m, material] of materials.entries()) {
  const picked = [];
  for (const g of groups)
    if (g.materialIndex === m) for (let i = g.start; i < g.start + g.count; i++) picked.push(i);
  if (picked.length === 0 || (noStrands && KINDS[kindOf(material)].strands)) continue;
  const n = picked.length;
  const place = street ? SHEET[kindOf(material)] : [0, 0, 1, 1];
  // On a sheet nothing may reach over the edge of its part.
  const wrap = (t) => (street && (t < 0 || t > 1) ? t - Math.floor(t) : t);
  const [pos, nor, tex] = [
    new Float32Array(n * 3),
    new Float32Array(n * 3),
    new Float32Array(n * 2),
  ];
  const [jnt, wgt] = [new Uint8Array(n * 4), new Float32Array(n * 4)];
  picked.forEach((from, i) => {
    v.fromBufferAttribute(position, from).applyMatrix4(upright);
    v.multiplyScalar(CM / scale);
    closed.elements.fill(0);
    for (let k = 0; k < 4; k++) {
      const move = curlOf[skinIndex.getComponent(from, k)] ?? STAYS;
      const w = skinWeight.getComponent(from, k);
      for (let e = 0; e < 16; e++) closed.elements[e] += move.elements[e] * w;
    }
    v.applyMatrix4(closed).toArray(pos, i * 3);
    v.fromBufferAttribute(normal, from)
      .transformDirection(upright)
      .transformDirection(closed)
      .toArray(nor, i * 3);
    const [x, y, w, h] = place;
    tex.set([x + wrap(uv.getX(from)) * w, y + wrap(1 - uv.getY(from)) * h], i * 2);
    const share = new Map();
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(from, k);
      const s = slot[skinIndex.getComponent(from, k)];
      if (w > 0) share.set(s, (share.get(s) ?? 0) + w);
    }
    const total = [...share.values()].reduce((a, b) => a + b, 0);
    [...share].forEach(([s, w], k) => {
      jnt[i * 4 + k] = s;
      wgt[i * 4 + k] = w / total;
    });
  });
  const kind = kindOf(material);
  const { size, roughness, strands } = KINDS[kind];
  const look = doc
    .createMaterial(`rocketbox_${kind}`)
    .setMetallicFactor(0)
    .setRoughnessFactor(roughness);
  if (street) {
    if (sheets.size === 0) {
      sheets.set('color', await sheet('color', 1536, 1024, 82));
      sheets.set('normal', await sheet('normal', 768, 512, 80));
    }
    look.setBaseColorTexture(sheets.get('color')).setNormalTexture(sheets.get('normal'));
  } else {
    look.setBaseColorTexture(await texture(`${material.name}_color.tga`, size, 82, strands));
    if (strands) look.setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true);
    else
      look.setNormalTexture(
        await texture(`${material.name}_normal.tga`, Math.min(size, NORMAL_SIZE), 80),
      );
    if (kind === 'body' || kind === 'head')
      look.setMetallicRoughnessTexture(await shine(material.name, roughness)).setRoughnessFactor(1);
  }
  const accessor = (type, array) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = doc
    .createPrimitive()
    .setMaterial(look)
    .setIndices(
      accessor(
        'SCALAR',
        Uint32Array.from({ length: n }, (_, i) => i),
      ),
    )
    .setAttribute('POSITION', accessor('VEC3', pos))
    .setAttribute('NORMAL', accessor('VEC3', nor))
    .setAttribute('TEXCOORD_0', accessor('VEC2', tex))
    .setAttribute('JOINTS_0', accessor('VEC4', jnt))
    .setAttribute('WEIGHTS_0', accessor('VEC4', wgt));
  parts.push({ prim, kind, strands, mesh: doc.createMesh(`${name}_${kind}`).addPrimitive(prim) });
}

// 5. Simplify, and add the far copy the game swaps to (same `_LOD` name as the other characters).
await doc.transform(weld(), dedup());
if (!street) for (const part of parts) if (part.kind === 'body') await noteGarment(part);
const count = (p) => p.getIndices().getCount() / 3;
const solid = parts.filter((p) => !p.strands);
for (const { prim } of parts) full += count(prim);
const solidCount = solid.reduce((n, { prim }) => n + count(prim), 0);
const meshes = parts.map((p) => p.mesh);
for (const { prim, kind } of solid) {
  const light = doc.createPrimitive().setMaterial(prim.getMaterial());
  light.setIndices(prim.getIndices().clone());
  for (const s of prim.listSemantics()) light.setAttribute(s, prim.getAttribute(s).clone());
  simplifyPrimitive(light, {
    simplifier: MeshoptSimplifier,
    ratio: FAR_TRIANGLES / solidCount,
    error: 0.03,
  });
  compactPrimitive(light);
  meshes.push(doc.createMesh(`${name}_${kind}_LOD`).addPrimitive(light));
  distant += count(light);
  if (solidCount > TRIANGLES)
    simplifyPrimitive(prim, {
      simplifier: MeshoptSimplifier,
      ratio: TRIANGLES / solidCount,
      error: 0.004,
    });
  compactPrimitive(prim);
}
for (const { prim } of parts) near += count(prim);
// Beside the skeleton, not under it: a skinned mesh takes its place from its bones alone.
for (const m of meshes) gltfScene.addChild(doc.createNode(m.getName()).setMesh(m).setSkin(skin));
await doc.transform(prune({ keepLeaves: true, keepSolidTextures: true }));
await io.write(outFile, doc);
console.log(
  `${outFile}: ${full} → ${near} triangles, ${distant} far away; built at ${(1 / scale).toFixed(3)}× ` +
    `and scaled back; ${(statSync(outFile).size / 1024).toFixed(0)} kB`,
);
