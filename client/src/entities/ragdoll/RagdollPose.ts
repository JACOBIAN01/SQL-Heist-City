import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { Blow } from './Blows';
import { POINT_NAMES, Ragdoll, type PointName, type RagdollWorld } from './Ragdoll';

/** Which joint of the skeleton each point is at; a head's point is its middle, not its neck. */
const JOINTS: Readonly<Record<PointName, string>> = {
  pelvis: 'pelvis',
  hipL: 'thigh_l',
  hipR: 'thigh_r',
  chest: 'spine_03',
  shoulderL: 'upperarm_l',
  shoulderR: 'upperarm_r',
  head: 'Head',
  elbowL: 'lowerarm_l',
  elbowR: 'lowerarm_r',
  handL: 'hand_l',
  handR: 'hand_r',
  kneeL: 'calf_l',
  kneeR: 'calf_r',
  footL: 'foot_l',
  footR: 'foot_r',
};

/** Bones that point from one joint to the next, parents first, and the part of the trunk they hang on. */
const LIMBS: readonly (readonly [
  bone: string,
  from: PointName,
  to: PointName,
  on: 'hips' | 'chest',
])[] = [
  ['neck_01', 'chest', 'head', 'chest'],
  ['upperarm_l', 'shoulderL', 'elbowL', 'chest'],
  ['lowerarm_l', 'elbowL', 'handL', 'chest'],
  ['upperarm_r', 'shoulderR', 'elbowR', 'chest'],
  ['lowerarm_r', 'elbowR', 'handR', 'chest'],
  ['thigh_l', 'hipL', 'kneeL', 'hips'],
  ['calf_l', 'kneeL', 'footL', 'hips'],
  ['thigh_r', 'hipR', 'kneeR', 'hips'],
  ['calf_r', 'kneeR', 'footR', 'hips'],
];
/** The spine shares the turn between hips and chest. */
const SPINE = [
  ['spine_01', 0.34],
  ['spine_02', 0.67],
  ['spine_03', 1],
] as const;

/** Whether a skeleton has all the joints a fall needs. */
export const canFall = (bones: ReadonlyMap<string, Object3D>): boolean =>
  Object.values(JOINTS).every((name) => bones.has(name));

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const basis = new Matrix4();
const turn = new Quaternion();
const swing = new Quaternion();
const hipsTurn = new Quaternion();
const chestTurn = new Quaternion();
const parentTurn = new Quaternion();

/** The way a trunk is turned, from its two sides and the way up. */
function frame(left: Vector3, right: Vector3, up: Vector3, out: Quaternion): Quaternion {
  a.subVectors(left, right).normalize();
  c.crossVectors(a, up).normalize();
  b.crossVectors(c, a);
  return out.setFromRotationMatrix(basis.makeBasis(a, b, c));
}

/**
 * Lets go of a skeleton: from now on its bones follow a {@link Ragdoll}. Made in the pose the body
 * is in, so the fall begins where the last step ended.
 */
export class RagdollPose {
  readonly doll: Ragdoll;
  /** Every bone's turn in the world, and the way each limb pointed, when it was let go. */
  private readonly turns = new Map<string, Quaternion>();
  private readonly ways = new Map<string, Vector3>();
  private readonly hipsFrom = new Quaternion();
  private readonly chestFrom = new Quaternion();
  private readonly trunk = new Vector3();

  constructor(
    private readonly model: Object3D,
    private readonly bones: ReadonlyMap<string, Object3D>,
    world: RagdollWorld,
    velocity: Vector3,
    blow?: Blow,
  ) {
    model.updateWorldMatrix(true, true);
    const pose = {} as Record<PointName, Vector3>;
    for (const name of POINT_NAMES) {
      const bone = bones.get(JOINTS[name]);
      if (!bone) throw new Error(`no ${JOINTS[name]} to fall with`);
      pose[name] = bone.getWorldPosition(new Vector3());
    }
    this.doll = new Ragdoll(pose, world, velocity, blow);
    const { points: p } = this.doll;
    this.trunk.subVectors(p.chest.at, p.pelvis.at);
    frame(p.hipL.at, p.hipR.at, this.trunk, this.hipsFrom).invert();
    frame(p.shoulderL.at, p.shoulderR.at, this.trunk, this.chestFrom).invert();
    for (const name of ['pelvis', ...SPINE.map(([n]) => n), ...LIMBS.map(([n]) => n)]) {
      const bone = bones.get(name);
      if (bone) this.turns.set(name, bone.getWorldQuaternion(new Quaternion()));
    }
    for (const [bone, from, to] of LIMBS)
      this.ways.set(bone, new Vector3().subVectors(p[to].at, p[from].at).normalize());
  }

  /** The middle of the body, for whoever follows it. */
  get at(): Vector3 {
    return this.doll.points.pelvis.at;
  }

  update(dtSeconds: number): void {
    if (this.doll.atRest) return; // and whoever clears the body away may move it
    this.doll.update(dtSeconds);
    this.apply();
  }

  /** Turns the bones to where the weights are. */
  apply(): void {
    const { points: p } = this.doll;
    const pelvis = this.bones.get('pelvis') as Object3D;
    this.trunk.subVectors(p.chest.at, p.pelvis.at);
    frame(p.hipL.at, p.hipR.at, this.trunk, hipsTurn).multiply(this.hipsFrom);
    frame(p.shoulderL.at, p.shoulderR.at, this.trunk, chestTurn).multiply(this.chestFrom);
    this.model.updateWorldMatrix(true, true);
    pelvis.parent?.worldToLocal(pelvis.position.copy(p.pelvis.at));
    this.aim('pelvis', hipsTurn);
    for (const [name, share] of SPINE) this.aim(name, turn.copy(hipsTurn).slerp(chestTurn, share));
    for (const [name, from, to, on] of LIMBS) {
      const trunkTurn = on === 'hips' ? hipsTurn : chestTurn;
      a.copy(this.ways.get(name) as Vector3).applyQuaternion(trunkTurn);
      b.subVectors(p[to].at, p[from].at).normalize();
      this.aim(name, turn.copy(swing.setFromUnitVectors(a, b)).multiply(trunkTurn));
    }
    this.model.updateMatrixWorld(true);
  }

  /** Gives a bone the turn it had when let go, turned on by `delta` (both in the world). */
  private aim(name: string, delta: Quaternion): void {
    const bone = this.bones.get(name);
    const from = this.turns.get(name);
    if (!bone?.parent || !from) return;
    bone.parent.getWorldQuaternion(parentTurn).invert();
    bone.quaternion.copy(parentTurn).multiply(delta).multiply(from);
    bone.updateWorldMatrix(false, false);
  }
}
