import {
  DataTexture,
  DataUtils,
  HalfFloatType,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  NearestFilter,
  Quaternion,
  RGBAFormat,
  Vector3,
  type AnimationClip,
  type Bone,
  type MeshStandardMaterial,
  type Object3D,
  type SkinnedMesh,
} from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { dropCopyOnceUploaded } from '../../render/dropCopy';
import { LOD_SUFFIX } from '../../entities/GltfCharacter';
import { DRESSED, dressedRegion, isHead } from '../../entities/clothRegions';
import { sampleMoves, type Move, type MoveFrames, type MoveSamples, type Sex } from './moves';
import { PaintedBody, RealClothes, TwoSheets, type PedestrianPaint } from './pedestrianPaint';

/** The skin of a body at one level of detail. */
export interface PedestrianShape {
  /** Per vertex, in one buffer: a graphics card takes only eight, and a person's own things need one more. */
  readonly attributes: Readonly<Record<string, InterleavedBufferAttribute>>;
  readonly index: Uint32Array;
}

/** A body with its moves worked out beforehand. */
export interface BakedPedestrian {
  /** `region` says what each vertex is, in the terms of `paint`. */
  readonly near: PedestrianShape;
  readonly far: PedestrianShape;
  /** One row per pose; per bone three texels, the rows of the matrix that carries the skin along. */
  readonly poses: DataTexture;
  readonly moves: Readonly<Record<Move, MoveFrames>>;
  /** Where the colours come from. */
  readonly paint: PedestrianPaint;
  /** Where the right hand is in a pose, for what it holds: the hand's own space to the figure's. */
  handAt(row: number, out: Matrix4): Matrix4;
}

export interface BakeOptions {
  /** In uniform, or a suit: nobody's clothes get a colour of their own. */
  readonly uniformed?: boolean;
  readonly sex?: Sex;
}

const HAIR = 4;
/** Fingers and toe tips go along with what they hang on: there are three of them for every other bone. */
const SMALL = /^(thumb|index|middle|ring|pinky)_|leaf/;

/**
 * Works out the skeleton in every pose a passer-by needs once, as a texture the graphics card reads.
 * Why: an animated player costs a skeleton worked out every frame; a street of a hundred people
 * cannot. Kept as bones instead of as finished skins, five minutes of recordings take less than
 * five seconds did, and the same poses serve a body at any level of detail.
 */
export function bakePedestrian(...who: Parameters<typeof baking>): BakedPedestrian {
  const work = baking(...who);
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

/** How long (ms) somebody arriving may hold up a frame. */
const SHARE = 3;

/**
 * The same, a little in every frame (`nextFrame` resolves when the next one begins).
 * Why: twenty people arrive while somebody is already playing, and each is a tenth of a second's work.
 */
export async function bakeMeanwhile(
  nextFrame: () => Promise<unknown>,
  ...who: Parameters<typeof baking>
): Promise<BakedPedestrian> {
  const work = baking(...who);
  let until = performance.now() + SHARE;
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
    if (performance.now() < until) continue;
    await nextFrame();
    until = performance.now() + SHARE;
  }
}

/** The work itself, which may be put down at every `yield`. */
function* baking(
  template: Object3D,
  clips: ReadonlyMap<string, AnimationClip>,
  { uniformed = false, sex = 'M' }: BakeOptions = {},
): Generator<void, BakedPedestrian, void> {
  const root = clone(template);
  const skinned: SkinnedMesh[] = [];
  root.traverse((n) => {
    if ((n as SkinnedMesh).isSkinnedMesh) skinned.push(n as SkinnedMesh);
  });
  const light = skinned.filter((m) => m.name.endsWith(LOD_SUFFIX));
  // Hair that is only strands, seen from both sides, is left to the players.
  const full = skinned.filter(
    (m) => !light.includes(m) && !((m.material as MeshStandardMaterial).alphaTest > 0),
  );
  const [first] = skinned;
  if (!first) throw new Error('nobody to bake');

  const samples = sampleMoves(clips, sex);
  const kept = first.skeleton.bones.filter((b) => !SMALL.test(b.name));
  const slotOf = first.skeleton.bones.map((bone) => {
    for (let b: Object3D | null = bone; b; b = b.parent) {
      const slot = kept.indexOf(b as Bone);
      if (slot >= 0) return slot;
    }
    return 0;
  });
  const painted = skinned.some((m) => m.geometry.hasAttribute('_region'));
  const shape = (parts: readonly SkinnedMesh[]) =>
    shapeOf(parts, slotOf, (mesh) => {
      const own = mesh.geometry.getAttribute('_region');
      if (painted) return (i) => (own ? Math.round(own.getX(i)) : HAIR);
      return uniformed && !isHead(mesh) ? () => DRESSED.asIs : dressedRegion(mesh);
    });
  yield;
  const near = shape(full.length > 0 ? full : light);
  yield;
  const far = light.length > 0 ? shape(light) : near;
  yield;
  const matrices = yield* pose(root, first, kept, samples);
  const poses = yield* textureOf(matrices, kept.length, samples.rows);
  const hand = Math.max(
    0,
    kept.findIndex((b) => b.name === 'hand_r'),
  );
  const hands = handsOf(matrices, kept.length, hand);
  const inverse = first.skeleton.boneInverses[first.skeleton.bones.indexOf(kept[hand] as Bone)];
  const handBind = new Matrix4().copy(inverse ?? new Matrix4()).invert();
  return {
    near,
    far,
    poses,
    moves: samples.moves,
    paint: painted ? new PaintedBody() : clothesOf(full.length > 0 ? full : light),
    handAt(row, out) {
      const o = row * 12;
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 4; c++) out.elements[c * 4 + r] = hands[o + r * 4 + c] as number;
      out.elements[3] = out.elements[7] = out.elements[11] = 0;
      out.elements[15] = 1;
      return out.multiply(handBind);
    },
  };
}

const mapOf = (mesh: SkinnedMesh | undefined) => mesh?.material as MeshStandardMaterial | undefined;

function clothesOf(parts: readonly SkinnedMesh[]): PedestrianPaint {
  const [head, body] = [mapOf(parts.find(isHead)), mapOf(parts.find((m) => !isHead(m)))];
  if (!head?.map || !body?.map)
    throw new Error('a person in real clothes needs a head and a body texture');
  // Those built for the street have both on one sheet; officers come as the players do.
  return head.map.source === body.map.source
    ? new RealClothes(body.map, body.normalMap)
    : new TwoSheets(head.map, body.map);
}

/** Position, normal, place on the texture, region, and four bones with their shares. */
const LAYOUT = {
  position: [0, 3],
  normal: [3, 3],
  uv: [6, 2],
  region: [8, 1],
  joints: [9, 4],
  weights: [13, 4],
} as const;
const STRIDE = 17;

function shapeOf(
  parts: readonly SkinnedMesh[],
  slotOf: readonly number[],
  regions: (mesh: SkinnedMesh) => (vertex: number) => number,
): PedestrianShape {
  const total = parts.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0);
  const data = new Float32Array(total * STRIDE);
  const index: number[] = [];
  const v = new Vector3();
  const order = [0, 1, 2, 3];
  let base = 0;
  for (const mesh of parts) {
    const g = mesh.geometry;
    const regionOf = regions(mesh);
    const [position, normal, uv, joints, weights] = [
      'position',
      'normal',
      'uv',
      'skinIndex',
      'skinWeight',
    ].map((name) => g.getAttribute(name));
    if (!position || !normal || !joints || !weights) throw new Error(`${mesh.name} has no skin`);
    for (let i = 0; i < position.count; i++) {
      const o = (base + i) * STRIDE;
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix).toArray(data, o);
      v.fromBufferAttribute(normal, i)
        .transformDirection(mesh.bindMatrix)
        .toArray(data, o + LAYOUT.normal[0]);
      if (uv) data.set([uv.getX(i), uv.getY(i)], o + LAYOUT.uv[0]);
      data[o + LAYOUT.region[0]] = regionOf(i);
      // The heaviest first: from afar only two count.
      order.sort((a, b) => weights.getComponent(i, b) - weights.getComponent(i, a));
      order.forEach((from, k) => {
        data[o + LAYOUT.joints[0] + k] = slotOf[joints.getComponent(i, from)] ?? 0;
        data[o + LAYOUT.weights[0] + k] = weights.getComponent(i, from);
      });
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(base + g.index.getX(i));
    else for (let i = 0; i < position.count; i++) index.push(base + i);
    base += position.count;
  }
  const buffer = new InterleavedBuffer(data, STRIDE);
  const attributes: Record<string, InterleavedBufferAttribute> = {};
  for (const [name, [offset, size]] of Object.entries(LAYOUT))
    attributes[name] = new InterleavedBufferAttribute(buffer, size, offset);
  return { attributes, index: Uint32Array.from(index) };
}

const ONE = new Vector3(1, 1, 1);

/** The skeleton worked out for every pose: twelve numbers per bone, the top three rows of its matrix. */
function* pose(
  root: Object3D,
  mesh: SkinnedMesh,
  kept: readonly Bone[],
  { moves, rows }: MoveSamples,
): Generator<void, Float32Array, void> {
  // Whatever the bones hang on takes part too, parents first.
  const chain = new Set<Object3D>();
  root.traverse((n) => {
    if (kept.includes(n as Bone)) for (let p: Object3D | null = n; p; p = p.parent) chain.add(p);
  });
  const nodes: Object3D[] = [];
  root.traverse((n) => {
    if (chain.has(n)) nodes.push(n);
  });
  const up = nodes.map((n) => (n.parent ? nodes.indexOf(n.parent) : -1));
  const slots = nodes.map((n) => kept.indexOf(n as Bone));
  const inverses = kept.map(
    (b) => mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(b)] ?? new Matrix4(),
  );
  const world = nodes.map(() => new Matrix4());
  const skin = new Matrix4();
  const at = new Vector3();
  const turn = new Quaternion();
  const out = new Float32Array(rows * kept.length * 12);
  for (const move of Object.values(moves)) {
    const tracks = nodes.map(({ name }) => ({
      turns: move.turns.get(name),
      places: move.places.get(name),
    }));
    for (let f = 0; f < move.count; f++) {
      if (f % 16 === 0) yield;
      nodes.forEach((node, n) => {
        const { turns, places } = tracks[n] as (typeof tracks)[number];
        if (places) at.fromArray(places, f * 3);
        else at.copy(node.position);
        if (up[n] === -1) at.y -= move.lower;
        if (turns) turn.fromArray(turns, f * 4);
        else turn.copy(node.quaternion);
        const m = world[n] as Matrix4;
        m.compose(at, turn, node.scale.equals(ONE) ? ONE : node.scale);
        const parent = world[up[n] ?? -1];
        if (parent) m.premultiply(parent);
        const slot = slots[n] as number;
        if (slot < 0) return;
        const e = skin.multiplyMatrices(m, inverses[slot] as Matrix4).elements;
        const o = ((move.start + f) * kept.length + slot) * 12;
        for (let r = 0; r < 3; r++)
          for (let c = 0; c < 4; c++) out[o + r * 4 + c] = e[c * 4 + r] as number;
      });
    }
  }
  return out;
}

/** The matrix of one bone in every pose. Why a copy: it lets the other fifty go, 3 MB for each person. */
function handsOf(matrices: Float32Array, bones: number, hand: number): Float32Array {
  const rows = matrices.length / (bones * 12);
  const out = new Float32Array(rows * 12);
  for (let row = 0; row < rows; row++) {
    const o = (row * bones + hand) * 12;
    out.set(matrices.subarray(o, o + 12), row * 12);
  }
  return out;
}

function* textureOf(
  matrices: Float32Array,
  bones: number,
  rows: number,
): Generator<void, DataTexture, void> {
  const half = new Uint16Array(matrices.length);
  for (let i = 0; i < half.length; i++) {
    if (i % 16384 === 0) yield;
    half[i] = DataUtils.toHalfFloat(matrices[i] as number);
  }
  const texture = new DataTexture(half, bones * 3, rows, RGBAFormat, HalfFloatType);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  dropCopyOnceUploaded(texture);
  return texture;
}
