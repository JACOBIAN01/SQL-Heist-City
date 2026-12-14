import {
  AnimationMixer,
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DataUtils,
  HalfFloatType,
  Matrix4,
  NearestFilter,
  RGBAFormat,
  Vector3,
  type AnimationClip,
  type MeshStandardMaterial,
  type Object3D,
  type SkinnedMesh,
} from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { LOD_SUFFIX } from '../../entities/GltfCharacter';
import { DRESSED, PaintedBody, RealClothes, type PedestrianPaint } from './pedestrianPaint';

/** What a passer-by can be seen doing, which clip shows it, and in how many still poses. */
export const MOVES = {
  idle: { clip: 'Idle_Loop', frames: 8, loop: true },
  walk: { clip: 'Walk_Loop', frames: 14, loop: true },
  run: { clip: 'Sprint_Loop', frames: 12, loop: true },
  down: { clip: 'Death01', frames: 16, loop: false },
  /** At the wheel: all that shows is head, shoulders and arms. */
  sit: { clip: 'Crouch_Idle_Loop', frames: 1, loop: true },
} as const;
export type Move = keyof typeof MOVES;
/**
 * A better seat, for people who have it: hands on the wheel instead of elbows through the door. It was
 * made for a high chair, so it goes this much (m) lower, or the head would be in the roof. Then the
 * legs are folded up to the `floor` (m above the road), or the feet would hang out below the car.
 */
export const SEAT = { clip: 'Driving_Loop', lower: 0.42, floor: 0.32 } as const;

export interface MoveFrames {
  readonly start: number;
  readonly count: number;
  readonly seconds: number;
  readonly loop: boolean;
}

/** A body with its moves worked out beforehand. */
export interface BakedPedestrian {
  /** Indexed triangles; `region` says what each vertex is, in the terms of `paint`. */
  readonly geometry: BufferGeometry;
  /** One column per vertex; two rows per frame, the positions and then the normals. */
  readonly poses: DataTexture;
  readonly moves: Readonly<Record<Move, MoveFrames>>;
  /** Where the colours come from. */
  readonly paint: PedestrianPaint;
}

const HAIR = 4;

/**
 * Works out every pose a passer-by needs once, as a texture the graphics card reads.
 * Why: an animated player costs a skeleton worked out every frame; a street of a hundred people
 * cannot. Played back from a texture, the whole crowd is one draw call per kind of body.
 */
export function bakePedestrian(
  template: Object3D,
  clips: ReadonlyMap<string, AnimationClip>,
  /** In uniform: nobody's clothes get a colour of their own. */
  uniformed = false,
): BakedPedestrian {
  const root = clone(template);
  const skinned: SkinnedMesh[] = [];
  root.traverse((n) => {
    if ((n as SkinnedMesh).isSkinnedMesh) skinned.push(n as SkinnedMesh);
  });
  // The light body others see from afar is plenty for somebody passing by.
  const light = skinned.filter((m) => m.name.endsWith(LOD_SUFFIX));
  const parts = light.length > 0 ? light : skinned;

  const vertices = parts.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0);
  const region = new Float32Array(vertices);
  const uv = new Float32Array(vertices * 2);
  // Bodies made to be painted say so per vertex; the others come in their own clothes.
  const painted = parts.some((m) => m.geometry.hasAttribute('_region'));
  const index: number[] = [];
  let base = 0;
  for (const mesh of parts) {
    const g = mesh.geometry;
    const count = g.getAttribute('position').count;
    const own = g.getAttribute('_region');
    const regionOf = painted
      ? (i: number) => (own ? Math.round(own.getX(i)) : HAIR)
      : uniformed && !isHead(mesh)
        ? () => DRESSED.asIs
        : dressedRegion(mesh);
    const at = g.getAttribute('uv');
    for (let i = 0; i < count; i++) {
      region[base + i] = regionOf(i);
      if (at) uv.set([at.getX(i), at.getY(i)], (base + i) * 2);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(base + g.index.getX(i));
    else for (let i = 0; i < count; i++) index.push(base + i);
    base += count;
  }

  const moves = {} as Record<Move, MoveFrames>;
  const rows = Object.values(MOVES).reduce((n, m) => n + m.frames, 0);
  const data = new Uint16Array(vertices * rows * 2 * 4);
  const mixer = new AnimationMixer(root);
  let row = 0;
  for (const [name, { clip: clipName, frames, loop }] of Object.entries(MOVES)) {
    const seat = name === 'sit' ? clips.get(SEAT.clip) : undefined;
    const clip = seat ?? clips.get(clipName);
    root.position.y = seat ? -SEAT.lower : 0;
    // A single pose lasts no time at all, and playing it divides by this.
    const seconds = clip?.duration || 1;
    moves[name as Move] = { start: row, count: frames, seconds, loop };
    mixer.stopAllAction();
    if (clip) mixer.clipAction(clip).play();
    for (let f = 0; f < frames; f++, row++) {
      // A loop's last pose is its first again; a fall ends on its last.
      mixer.setTime(
        Math.min(seconds - 1e-3, (f / (loop ? frames : Math.max(1, frames - 1))) * seconds),
      );
      root.updateMatrixWorld(true);
      writePose(parts, data, row * 2 * vertices * 4, vertices, seat ? SEAT.floor : -Infinity);
    }
  }
  mixer.stopAllAction();

  const geometry = new BufferGeometry();
  // Never read by the shader, but three counts vertices by it.
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setAttribute('region', new BufferAttribute(region, 1));
  if (!painted) geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const poses = new DataTexture(data, vertices, rows * 2, RGBAFormat, HalfFloatType);
  poses.minFilter = poses.magFilter = NearestFilter;
  poses.needsUpdate = true;
  return { geometry, poses, moves, paint: painted ? new PaintedBody() : clothesOf(parts) };
}

const mapOf = (mesh: SkinnedMesh | undefined) =>
  (mesh?.material as MeshStandardMaterial | undefined)?.map ?? undefined;
const isHead = (mesh: SkinnedMesh) => /head/.test((mesh.material as MeshStandardMaterial).name);

function clothesOf(parts: readonly SkinnedMesh[]): RealClothes {
  const [head, body] = [mapOf(parts.find(isHead)), mapOf(parts.find((m) => !isHead(m)))];
  if (!head || !body) throw new Error('a person in real clothes needs a head and a body texture');
  return new RealClothes(head, body);
}

/** What each bone would have a piece of cloth be. The hips have no say: shirts and trousers share them. */
const WORN_ON: readonly [RegExp, number][] = [
  [/^(spine|clavicle|upperarm|lowerarm)_/, DRESSED.top],
  [/^(thigh|calf)_/, DRESSED.legs],
  [/^(hand|thumb|index|middle|ring|pinky|foot|ball)_/, DRESSED.asIs],
];

/**
 * Head, top, trousers or neither (hands, shoes), per vertex. A shirt and a pair of trousers are
 * separate pieces, and each piece goes by the bones that move most of it.
 * Why: going by the nearest bone alone, the hips of the trousers take the colour of the shirt.
 */
function dressedRegion(mesh: SkinnedMesh): (vertex: number) => number {
  if (isHead(mesh)) return () => DRESSED.head;
  const joints = mesh.geometry.getAttribute('skinIndex');
  const weights = mesh.geometry.getAttribute('skinWeight');
  const { bones } = mesh.skeleton;
  const wornOn = bones.map(({ name }) => WORN_ON.find(([pattern]) => pattern.test(name))?.[1]);
  const pieceOf = piecesOf(mesh.geometry);
  /** Per piece, the weight on it for every kind of region. */
  const votes = new Map<number, number[]>();
  for (let i = 0; i < joints.count; i++) {
    const piece = pieceOf(i);
    const tally = votes.get(piece) ?? [0, 0, 0, 0];
    votes.set(piece, tally);
    for (let k = 0; k < 4; k++) {
      const region = wornOn[joints.getComponent(i, k)];
      if (region !== undefined)
        tally[region] = (tally[region] as number) + weights.getComponent(i, k);
    }
  }
  return (i) => {
    const tally = votes.get(pieceOf(i)) ?? [];
    const most = Math.max(...tally);
    return most > 0 ? tally.indexOf(most) : DRESSED.asIs;
  };
}

/** Which connected piece of the surface a vertex is in, named by one vertex of it. */
function piecesOf(geometry: BufferGeometry): (vertex: number) => number {
  const { index } = geometry;
  const parent = Uint32Array.from({ length: geometry.getAttribute('position').count }, (_, i) => i);
  const find = (i: number): number => {
    let at = i;
    while (parent[at] !== at) at = parent[at] = parent[parent[at] as number] as number;
    return at;
  };
  if (index)
    for (let i = 0; i < index.count; i += 3)
      for (const k of [1, 2]) parent[find(index.getX(i + k))] = find(index.getX(i));
  return find;
}

const bone = new Matrix4();
const sum = new Matrix4();
const at = new Vector3();
const normal = new Vector3();

/** Every vertex as the skeleton holds it now, into one row of positions and one of normals. */
function writePose(
  parts: readonly SkinnedMesh[],
  data: Uint16Array,
  offset: number,
  stride: number,
  floor: number,
): void {
  let o = offset;
  const one = DataUtils.toHalfFloat(1);
  for (const mesh of parts) {
    const g = mesh.geometry;
    const position = g.getAttribute('position');
    const normals = g.getAttribute('normal');
    const joints = g.getAttribute('skinIndex');
    const weights = g.getAttribute('skinWeight');
    const { bones, boneInverses } = mesh.skeleton;
    const matrices = bones.map((b, i) =>
      new Matrix4().multiplyMatrices(b.matrixWorld, boneInverses[i] ?? new Matrix4()),
    );
    for (let i = 0; i < position.count; i++) {
      sum.elements.fill(0);
      for (let k = 0; k < 4; k++) {
        const w = weights.getComponent(i, k);
        if (w === 0) continue;
        bone.copy(matrices[joints.getComponent(i, k)] ?? bone.identity());
        for (let e = 0; e < 16; e++)
          sum.elements[e] = (sum.elements[e] as number) + (bone.elements[e] as number) * w;
      }
      sum.multiply(mesh.bindMatrix);
      at.fromBufferAttribute(position as BufferAttribute, i).applyMatrix4(sum);
      normal.fromBufferAttribute(normals as BufferAttribute, i).transformDirection(sum);
      data[o] = DataUtils.toHalfFloat(at.x);
      data[o + 1] = DataUtils.toHalfFloat(Math.max(at.y, floor));
      data[o + 2] = DataUtils.toHalfFloat(at.z);
      data[o + 3] = one;
      const n = o + stride * 4;
      data[n] = DataUtils.toHalfFloat(normal.x);
      data[n + 1] = DataUtils.toHalfFloat(normal.y);
      data[n + 2] = DataUtils.toHalfFloat(normal.z);
      data[n + 3] = one;
      o += 4;
    }
  }
}
