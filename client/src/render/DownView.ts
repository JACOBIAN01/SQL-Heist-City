import type { PerspectiveCamera } from 'three';
import { raycastMap, type GameMap } from '@heist/shared';

/** From here it starts, up it goes to there (m), in about this long (s). */
const LOW = 1.1;
const HIGH = 4.6;
const NEAR = 2.4;
const FAR = 4.2;
const RISE_SECONDS = 4;
/** Round the body meanwhile (rad/s). */
const TURN = 0.16;
const WALL_MARGIN = 0.3;

/** While you are out cold: the camera rises slowly over where you lie, and round it. */
export class DownView {
  private since = 0;
  private yaw: number | undefined;

  constructor(
    private readonly map: GameMap,
    /** Less motion: it stays still, high up. */
    private readonly calm: () => boolean = () => false,
  ) {}

  /** On your feet again: next time it starts afresh. */
  stop(): void {
    this.since = 0;
    this.yaw = undefined;
  }

  /** `from` is the way you looked (yaw) when you fell. */
  place(
    camera: PerspectiveCamera,
    body: { x: number; y: number; z: number },
    from: number,
    dtSeconds: number,
  ): void {
    this.yaw ??= from;
    this.since += dtSeconds;
    const calm = this.calm();
    if (!calm) this.yaw += TURN * dtSeconds;
    const t = calm ? 1 : Math.min(1, this.since / RISE_SECONDS);
    const risen = t * t * (3 - 2 * t);
    const away = NEAR + (FAR - NEAR) * risen;
    const up = LOW + (HIGH - LOW) * risen;
    const eye = { x: body.x, y: body.y + 0.5, z: body.z };
    const to = { x: Math.sin(this.yaw) * away, y: up - 0.5, z: Math.cos(this.yaw) * away };
    const long = Math.hypot(to.x, to.y, to.z);
    const [dx, dy, dz] = [to.x / long, to.y / long, to.z / long];
    const hit = raycastMap(this.map, eye.x, eye.y, eye.z, dx, dy, dz, long + WALL_MARGIN);
    const reach = hit === undefined ? long : Math.max(0.5, hit - WALL_MARGIN);
    camera.position.set(eye.x + dx * reach, eye.y + dy * reach, eye.z + dz * reach);
    camera.lookAt(eye.x, eye.y - 0.2, eye.z);
  }
}
