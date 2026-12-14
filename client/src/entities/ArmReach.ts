import { Quaternion, Vector3, type Object3D } from 'three';

/** An arm never locks quite straight. */
const LONGEST = 0.995;

/**
 * Puts a hand exactly where it has to be, by bending the elbow and swinging the shoulder after the
 * animation has played. The hand itself keeps the turn the animation gave it.
 * Pattern: Procedural layer (two-bone inverse kinematics) — Why: a clip holds the gun it was made
 * with. Ours differ in length and follow the aim up and down, and only a hand worked out from the
 * gun stays on it.
 */
export class ArmReach {
  /** The mixer skips bones whose value did not change, so what is added here must be taken off again. */
  private readonly before = [new Quaternion(), new Quaternion(), new Quaternion()] as const;
  private applied = false;
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly axis = new Vector3();
  private readonly turn = new Quaternion();
  private readonly parent = new Quaternion();
  private readonly handTurn = new Quaternion();

  constructor(
    private readonly upper: Object3D,
    private readonly lower: Object3D,
    private readonly hand: Object3D,
  ) {}

  /** Back to the animation's own pose; call before the mixer runs. */
  undo(): void {
    if (!this.applied) return;
    this.applied = false;
    this.upper.quaternion.copy(this.before[0]);
    this.lower.quaternion.copy(this.before[1]);
    this.hand.quaternion.copy(this.before[2]);
  }

  /** Whether the arm is long enough to bring the hand to `target` (world). */
  canReach(target: Vector3): boolean {
    const { a, b, c } = this;
    a.setFromMatrixPosition(this.upper.matrixWorld);
    b.setFromMatrixPosition(this.lower.matrixWorld);
    c.setFromMatrixPosition(this.hand.matrixWorld);
    return a.distanceTo(target) < (a.distanceTo(b) + b.distanceTo(c)) * LONGEST;
  }

  /** Brings the hand `weight` (0–1) of the way to `target` (world). World matrices must be up to date. */
  apply(target: Vector3, weight: number): void {
    this.undo();
    if (weight <= 0) return;
    this.before[0].copy(this.upper.quaternion);
    this.before[1].copy(this.lower.quaternion);
    this.before[2].copy(this.hand.quaternion);
    this.applied = true;
    const { a, b, c, from, to } = this;
    a.setFromMatrixPosition(this.upper.matrixWorld);
    b.setFromMatrixPosition(this.lower.matrixWorld);
    c.setFromMatrixPosition(this.hand.matrixWorld);
    this.hand.getWorldQuaternion(this.handTurn);
    const goal = to
      .copy(target)
      .lerp(c, 1 - weight)
      .sub(a);
    const upperLength = a.distanceTo(b);
    const lowerLength = b.distanceTo(c);
    const reach = Math.min(goal.length(), (upperLength + lowerLength) * LONGEST);

    // The elbow opens or closes until the wrist is the right distance from the shoulder…
    from.copy(a).sub(b).normalize();
    c.sub(b).normalize();
    const cosine =
      (upperLength ** 2 + lowerLength ** 2 - reach ** 2) / (2 * upperLength * lowerLength);
    const bend = Math.acos(Math.max(-1, Math.min(1, cosine))) - from.angleTo(c);
    this.axis.crossVectors(from, c);
    if (this.axis.lengthSq() > 1e-8) this.rotate(this.lower, this.axis.normalize(), bend);

    // …then the shoulder swings the whole arm onto it.
    from.setFromMatrixPosition(this.hand.matrixWorld).sub(a).normalize();
    this.turn.setFromUnitVectors(from, goal.normalize());
    this.turnBy(this.upper, this.turn);

    this.lower.getWorldQuaternion(this.parent).invert();
    this.hand.quaternion.copy(this.handTurn).premultiply(this.parent);
    this.hand.updateWorldMatrix(false, true);
  }

  private rotate(bone: Object3D, axis: Vector3, angle: number): void {
    this.turnBy(bone, this.turn.setFromAxisAngle(axis, angle));
  }

  /** Turns a bone by a turn given in world space. */
  private turnBy(bone: Object3D, turn: Quaternion): void {
    if (bone.parent) bone.parent.getWorldQuaternion(this.parent);
    else this.parent.identity();
    bone.quaternion.premultiply(this.parent).premultiply(turn).premultiply(this.parent.invert());
    bone.updateWorldMatrix(false, true);
  }
}
