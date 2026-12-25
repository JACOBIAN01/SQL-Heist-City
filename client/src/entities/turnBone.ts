import { Quaternion, type Object3D } from 'three';

const parent = new Quaternion();

/** Turns a bone by a turn given in world space. World matrices must be up to date, and are again after. */
export function turnBone(bone: Object3D, turn: Quaternion): void {
  if (bone.parent) bone.parent.getWorldQuaternion(parent);
  else parent.identity();
  bone.quaternion.premultiply(parent).premultiply(turn).premultiply(parent.invert());
  bone.updateWorldMatrix(false, true);
}
