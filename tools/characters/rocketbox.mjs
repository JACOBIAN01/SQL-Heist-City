import { readFileSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

/** Our bone for each Rocketbox one. Anything not listed (the face) moves with its nearest listed parent. */
const BONES = {
  Pelvis: 'pelvis',
  Spine: 'spine_01',
  Spine1: 'spine_02',
  Spine2: 'spine_03',
  Neck: 'neck_01',
  Head: 'head',
};
const SIDE_BONES = {
  Clavicle: 'clavicle',
  UpperArm: 'upperarm',
  Forearm: 'lowerarm',
  Hand: 'hand',
  Thigh: 'thigh',
  Calf: 'calf',
  Foot: 'foot',
  Toe0: 'ball',
};
const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
for (const [theirs, ours] of [
  ['L', 'l'],
  ['R', 'r'],
]) {
  for (const [from, to] of Object.entries(SIDE_BONES)) BONES[`${theirs}_${from}`] = `${to}_${ours}`;
  FINGERS.forEach((finger, f) =>
    ['', '1', '2'].forEach((joint, j) => {
      BONES[`${theirs}_Finger${f}${joint}`] = `${finger}_0${j + 1}_${ours}`;
    }),
  );
}

export const ourBone = (name) => BONES[name.replace(/^Bip01[_ ]/, '').replaceAll(' ', '_')];

/** Reads a Rocketbox FBX; FBXLoader only needs a DOM to make texture objects we never look at. */
export function readFbx(file) {
  globalThis.window ??= globalThis;
  globalThis.document ??= {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }),
  };
  const bytes = readFileSync(file);
  const scene = new FBXLoader().parse(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    '',
  );
  scene.updateMatrixWorld(true);
  return scene;
}

/** The target skeleton (Quaternius / Mesh2Motion names) at rest: name → parent, world position and turn. */
export function readSkeleton(doc) {
  const bones = new Map();
  const visit = (node, parent) => {
    const name = node.getName();
    const m = new Matrix4().fromArray(node.getWorldMatrix());
    const at = new Vector3();
    const turn = new Quaternion();
    m.decompose(at, turn, new Vector3());
    const known = bones.has(parent) ? parent : undefined;
    if (!/leaf/.test(name)) bones.set(name, { name, parent: known, at, turn });
    for (const child of node.listChildren()) visit(child, name);
  };
  for (const node of doc.getRoot().listScenes()[0].listChildren()) visit(node, undefined);
  return bones;
}

/** The child each bone points at. Others keep their own rest pose: both people stand upright and face +z. */
function pointsAt(name) {
  const [part, side] = [name.slice(0, -2), name.slice(-2)];
  const next = { upperarm: 'lowerarm', lowerarm: 'hand', thigh: 'calf', calf: 'foot' }[part];
  if (next) return next + side;
  const joint = /^(thumb|index|middle|ring|pinky)_0([12])$/.exec(part);
  return joint ? `${joint[1]}_0${Number(joint[2]) + 1}${side}` : undefined;
}

const direction = (bones, from, to) => bones.get(to).at.clone().sub(bones.get(from).at).normalize();

/** Turn that carries one pair of directions onto another: the first exactly, the second as near as it goes. */
function frameTurn(a, aSide, b, bSide) {
  const basis = (x, side) => {
    const z = new Vector3().crossVectors(x, side).normalize();
    return new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z);
  };
  return new Quaternion().setFromRotationMatrix(
    basis(b, bSide).multiply(basis(a, aSide).transpose()),
  );
}

/**
 * Rest pose for a Rocketbox person on our skeleton: their joints, our bone axes.
 * Why: the two rest differently (arms 45° down against straight out). Each bone's axes are set so
 * that our T-pose turns, applied to this body, put its limbs exactly where ours would be. From then
 * on a clip made for our skeleton plays on this body as it is, so one animation file serves everyone.
 */
export function fitSkeleton(reference, joints) {
  const fitted = new Map();
  for (const [name, ref] of reference) {
    const at = joints.get(name)?.at;
    if (!at) {
      fitted.set(name, { ...ref });
      continue;
    }
    const toReference = new Quaternion();
    const next = pointsAt(name);
    if (next)
      toReference.setFromUnitVectors(
        direction(joints, name, next),
        direction(reference, name, next),
      );
    else if (/^hand_/.test(name)) {
      const side = name.slice(-2);
      const palm = (b) => [
        direction(b, name, `middle_01${side}`),
        direction(b, `pinky_01${side}`, `index_01${side}`),
      ];
      toReference.copy(frameTurn(...palm(joints), ...palm(reference)));
    } else if (/^(foot|ball)_/.test(name)) {
      // Feet are flat on the floor in both: only their toes-out angle may differ, never their tilt.
      const side = name.slice(-2);
      const flat = (b) => direction(b, `foot${side}`, `ball${side}`).setY(0).normalize();
      toReference.setFromUnitVectors(flat(joints), flat(reference));
    } else if (/^\w+_03_[lr]$/.test(name) && !/^spine/.test(name)) {
      // A fingertip has no child to point at: it keeps the bend of the joint before it.
      toReference.copy(fitted.get(name.replace('_03_', '_02_')).toReference);
    }
    fitted.set(name, {
      name,
      parent: ref.parent,
      at: at.clone(),
      turn: toReference.clone().invert().multiply(ref.turn),
      toReference,
    });
  }
  return fitted;
}
