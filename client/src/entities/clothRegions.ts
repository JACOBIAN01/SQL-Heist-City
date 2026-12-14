import type { BufferGeometry, MeshStandardMaterial, SkinnedMesh } from 'three';

/** What a vertex of a dressed person belongs to. */
export const DRESSED = { head: 0, top: 1, asIs: 2, legs: 3 } as const;

export const isHead = (mesh: SkinnedMesh) =>
  /head/.test((mesh.material as MeshStandardMaterial).name);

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
export function dressedRegion(mesh: SkinnedMesh): (vertex: number) => number {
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
