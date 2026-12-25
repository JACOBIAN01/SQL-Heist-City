import { Quaternion, Vector3, type Object3D } from 'three';
import { ArmReach } from './ArmReach';
import type { RagdollWorld } from './ragdoll/Ragdoll';
import { turnBone } from './turnBone';

/** What feet need to know of the world: the floor, and when to look up what is near. */
export type Floor = Pick<RagdollWorld, 'gather' | 'floorAt'>;

/** A foot finds a step this far (m) above or below the body's own; further off it is a wall or a drop. */
const REACH_UP = 0.42;
const REACH_DOWN = 0.36;
/** How fast (m/s) a foot and the body follow a step, and how much more for each m/s of travel. */
const FOLLOW = 1.8;
const FOLLOW_PER_SPEED = 0.7;
/** From the ankle to the ball of the foot, and to the heel (m). */
const TOE = 0.14;
const HEEL = 0.06;
/** More than this between toe and heel (m) is the edge of a step, not a slope. */
const EDGE = 0.1;
/** A foot this high (m) over its floor hangs loose. */
const LIFTED = 0.22;
/** How fast (1/s) feet let go of the ground in a jump, and find it again. */
const GRIP_RATE = 14;

interface Leg {
  readonly foot: Object3D;
  readonly reach: ArmReach;
  /** The floor under this foot as it last stood (world height). */
  floor: number;
}

const toward = (from: number, to: number, most: number) =>
  from + Math.max(-most, Math.min(most, to - from));

/**
 * Stands each foot on the ground that is really there: one on the kerb and one in the gutter, both
 * along a slope. The hips sink until the lower foot reaches, and the body climbs a step instead of
 * jumping onto it.
 * Pattern: Procedural layer (two-bone inverse kinematics) — Why: every clip was recorded on a flat
 * floor, and the server only knows one height for the whole body.
 */
export class FootPlant {
  private readonly ankle = new Vector3();
  private readonly ahead = new Vector3();
  private readonly right = new Vector3();
  private readonly tilt = new Quaternion();
  private readonly hips = new Vector3();
  private applied = false;
  private grip = 0;
  private height: number | undefined;

  private constructor(
    private readonly pelvis: Object3D,
    private readonly legs: readonly Leg[],
  ) {}

  /** For bodies with legs; the stand-ins have none. */
  static of(bones: ReadonlyMap<string, Object3D>): FootPlant | undefined {
    const pelvis = bones.get('pelvis');
    const legs = ['l', 'r'].flatMap((side) => {
      const [thigh, calf, foot] = ['thigh', 'calf', 'foot'].map((b) => bones.get(`${b}_${side}`));
      return thigh && calf && foot
        ? [{ foot, reach: new ArmReach(thigh, calf, foot), floor: 0 }]
        : [];
    });
    return pelvis && legs.length === 2 ? new FootPlant(pelvis, legs) : undefined;
  }

  /** Back to the animation's own pose; call before the mixer runs. */
  undo(): void {
    if (!this.applied) return;
    this.applied = false;
    for (const leg of this.legs) leg.reach.undo();
    this.pelvis.position.copy(this.hips);
  }

  /** Forgets where it stood: the body is somewhere else now, or nobody is looking. */
  reset(): void {
    this.height = undefined;
  }

  /** `body` stands at its own height, facing −z in its space. `speed` is over the ground (m/s). */
  apply(body: Object3D, floor: Floor, onGround: boolean, speed: number, dtSeconds: number): void {
    const at = body.position;
    this.grip += ((onGround ? 1 : 0) - this.grip) * (1 - Math.exp(-GRIP_RATE * dtSeconds));
    if (this.height === undefined || !onGround || Math.abs(at.y - this.height) > 1) {
      this.height = at.y;
      for (const leg of this.legs) leg.floor = at.y;
      if (this.grip < 0.02) return;
    }
    const most = (FOLLOW + speed * FOLLOW_PER_SPEED) * dtSeconds;
    this.height = toward(this.height, at.y, most);
    body.updateWorldMatrix(true, true);
    this.ahead.set(0, 0, -1).transformDirection(body.matrixWorld);
    this.right.set(1, 0, 0).transformDirection(body.matrixWorld);
    floor.gather?.(at);

    const floorAt = (x: number, z: number) => {
      const y = floor.floorAt(x, at.y + REACH_UP - 0.12, z);
      return y > at.y + REACH_UP || y < at.y - REACH_DOWN ? at.y : y;
    };
    let sink = 0;
    for (const leg of this.legs) {
      const ankle = this.ankle.setFromMatrixPosition(leg.foot.matrixWorld);
      leg.floor = toward(leg.floor, floorAt(ankle.x, ankle.z), most);
      sink = Math.min(sink, leg.floor - this.height);
    }
    // Hips first: from there both legs can reach.
    const { pelvis } = this;
    this.hips.copy(pelvis.position);
    this.applied = true;
    const lower = (this.height - at.y + sink) * this.grip;
    if (pelvis.parent && Math.abs(lower) > 1e-4) {
      const to = this.ankle.setFromMatrixPosition(pelvis.matrixWorld);
      to.y += lower;
      pelvis.position.copy(pelvis.parent.worldToLocal(to));
      pelvis.updateWorldMatrix(false, true);
    }
    for (const { foot, reach, floor: under } of this.legs) {
      const ankle = this.ankle.setFromMatrixPosition(foot.matrixWorld);
      // As far over its own floor as the recording has it over a flat one.
      const lift = ankle.y - lower - at.y;
      ankle.y = under + lift;
      reach.apply(ankle, this.grip);
      const { x, z } = ankle;
      const slope =
        floorAt(x + this.ahead.x * TOE, z + this.ahead.z * TOE) -
        floorAt(x - this.ahead.x * HEEL, z - this.ahead.z * HEEL);
      const firm = this.grip * Math.max(0, 1 - Math.max(0, lift - 0.1) / LIFTED);
      if (Math.abs(slope) < 1e-3 || Math.abs(slope) > EDGE) continue;
      this.tilt.setFromAxisAngle(this.right, Math.atan2(slope, TOE + HEEL) * firm);
      turnBone(foot, this.tilt);
    }
  }
}
