import { Quaternion, Vector3, type Object3D } from 'three';
import { ArmReach } from './ArmReach';

/** What somebody on a motorbike holds on to, in their own space (feet at the origin, facing −z). */
export interface Grip {
  /** The right wrist (m); the left one mirrors it. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** How far the back bends toward it at least (rad); short arms bend it further. */
  readonly stoop: number;
  /** How far up the seat they slide (m): the recorded driver sits well back. */
  readonly forward: number;
}

const ACROSS = new Vector3(1, 0, 0);
/** The head comes up again by this share of the stoop: eyes on the road. */
const HEAD_UP = 0.75;
/** A back that has to reach bends in steps of this (rad), this many at most. */
const STOOP_STEP = 0.06;
const STOOP_STEPS = 8;

/**
 * A rider's hands on the handlebar, or on the waist of whoever is in front: the back bends, the head
 * stays up and both arms reach. Laid over the animation each frame and taken off before the next.
 * Why apart from the clip: the recorded seat is that of a car, and no clip knows where our bike's
 * handlebar is or how long this person's arms are.
 */
export class RidingReach {
  private readonly rest: [Quaternion, Quaternion] = [new Quaternion(), new Quaternion()];
  private applied = false;
  private readonly at = new Vector3();
  private readonly axis = new Vector3();
  private readonly turn = new Quaternion();
  private readonly parent = new Quaternion();
  private readonly root = new Quaternion();

  private constructor(
    private readonly spine: Object3D,
    private readonly head: Object3D,
    private readonly right: ArmReach,
    private readonly left: ArmReach,
  ) {}

  /** For a rig with arms, spine and head; undefined for the others. */
  static of(bones: ReadonlyMap<string, Object3D>): RidingReach | undefined {
    const arm = (side: 'l' | 'r') => {
      const [upper, lower, hand] = ['upperarm', 'lowerarm', 'hand'].map((b) =>
        bones.get(`${b}_${side}`),
      );
      return upper && lower && hand ? new ArmReach(upper, lower, hand) : undefined;
    };
    const [spine, head, right, left] = [
      bones.get('spine_01'),
      bones.get('Head'),
      arm('r'),
      arm('l'),
    ];
    return spine && head && right && left ? new RidingReach(spine, head, right, left) : undefined;
  }

  /** Back to the animation's own pose; call before the mixer runs. */
  undo(): void {
    if (!this.applied) return;
    this.applied = false;
    this.right.undo();
    this.left.undo();
    this.spine.quaternion.copy(this.rest[0]);
    this.head.quaternion.copy(this.rest[1]);
  }

  /** `rightFree` (0–1): how far the right hand is busy with a gun instead. */
  apply(rider: Object3D, grip: Grip, rightFree: number): void {
    this.undo();
    this.applied = true;
    this.rest[0].copy(this.spine.quaternion);
    this.rest[1].copy(this.head.quaternion);
    rider.updateWorldMatrix(true, true);
    rider.getWorldQuaternion(this.root);
    let { stoop } = grip;
    this.bend(this.spine, -stoop);
    rider.localToWorld(this.at.set(grip.x, grip.y, grip.z));
    for (let i = 0; i < STOOP_STEPS && !this.right.canReach(this.at); i++) {
      this.bend(this.spine, -STOOP_STEP);
      stoop += STOOP_STEP;
    }
    this.bend(this.head, stoop * HEAD_UP);
    this.right.apply(this.at, 1 - rightFree);
    this.left.apply(rider.localToWorld(this.at.set(-grip.x, grip.y, grip.z)), 1);
  }

  /** Nods a bone about the rider's own left-to-right axis (positive is up and back). */
  private bend(bone: Object3D, angle: number): void {
    this.axis.copy(ACROSS).applyQuaternion(this.root);
    this.turn.setFromAxisAngle(this.axis, angle);
    if (bone.parent) bone.parent.getWorldQuaternion(this.parent);
    else this.parent.identity();
    // A turn given in world space, made in the parent's.
    bone.quaternion
      .premultiply(this.parent)
      .premultiply(this.turn)
      .premultiply(this.parent.invert());
    bone.updateWorldMatrix(false, true);
  }
}
