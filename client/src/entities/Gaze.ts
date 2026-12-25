import { Quaternion, Vector3, type Object3D } from 'three';
import { turnBone } from './turnBone';

/** As far as a neck turns (rad) to the side, up and down. */
const SIDE = 1.15;
const UP = 0.55;
const DOWN = 0.6;
/** Further round than this (rad) nobody tries: they look ahead again. */
const BEHIND = 2.5;
/** How quickly a head follows the eyes (1/s). */
const RATE = 9;
/** What the neck takes of a turn; the head does the rest. */
const NECK = 0.4;

const wrapped = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Turns neck and head to where a player is looking, which the server sends for everybody.
 * Why: it is how you can tell that somebody has seen you, before their body or their gun says so.
 */
export class Gaze {
  private readonly before = [new Quaternion(), new Quaternion()] as const;
  private applied = false;
  private readonly turn = new Quaternion();
  private readonly tip = new Quaternion();
  private readonly up = new Vector3();
  private readonly right = new Vector3();
  private side = 0;
  private high = 0;

  private constructor(
    private readonly neck: Object3D,
    private readonly head: Object3D,
  ) {}

  static of(bones: ReadonlyMap<string, Object3D>): Gaze | undefined {
    const [neck, head] = [bones.get('neck_01'), bones.get('Head')];
    return neck && head ? new Gaze(neck, head) : undefined;
  }

  /** Back to the animation's own pose; call before the mixer runs. */
  undo(): void {
    if (!this.applied) return;
    this.applied = false;
    this.neck.quaternion.copy(this.before[0]);
    this.head.quaternion.copy(this.before[1]);
  }

  /** `yaw` away from where the body faces, `pitch` up (rad). `share` is how much of it to follow (0–1). */
  apply(body: Object3D, yaw: number, pitch: number, share: number, dtSeconds: number): void {
    const to = wrapped(yaw);
    const eager = Math.abs(to) > BEHIND ? 0 : share;
    const ease = 1 - Math.exp(-RATE * dtSeconds);
    this.side += (Math.max(-SIDE, Math.min(SIDE, to)) * eager - this.side) * ease;
    this.high += (Math.max(-DOWN, Math.min(UP, pitch)) * eager - this.high) * ease;
    if (Math.abs(this.side) + Math.abs(this.high) < 1e-3) return;
    this.before[0].copy(this.neck.quaternion);
    this.before[1].copy(this.head.quaternion);
    this.applied = true;
    this.up.set(0, 1, 0).transformDirection(body.matrixWorld);
    this.neck.updateWorldMatrix(true, true);
    this.bend(this.neck, body, NECK);
    this.bend(this.head, body, 1 - NECK);
  }

  private bend(bone: Object3D, body: Object3D, part: number): void {
    this.turn.setFromAxisAngle(this.up, this.side * part);
    this.right.set(1, 0, 0).transformDirection(body.matrixWorld);
    this.tip.setFromAxisAngle(this.right, this.high * part);
    turnBone(bone, this.turn.multiply(this.tip));
  }
}
