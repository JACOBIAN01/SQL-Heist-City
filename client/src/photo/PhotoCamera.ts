import type { PerspectiveCamera } from 'three';
import { raycastMap, type GameMap } from '@heist/shared';

/** How far (m) from your head the camera may go: far enough for a picture, not to spy round a block. */
export const REACH = 4;
/** Metres a second it flies. */
const SPEED = 2.2;
/** Radians per pixel of the mouse, at a normal field of view. */
const TURN = 0.0016;
const MAX_PITCH = 1.5;
const MAX_ROLL = 0.8;
const FOV = { min: 12, max: 95, normal: 60 };
/** Your head, from your feet (m). The camera must be able to see it: it cannot go through a wall. */
const HEAD = 1.55;
const WALL_MARGIN = 0.2;
const NEVER_NEARER = 0.35;

interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** The camera of photo mode: it flies freely, but stays near you and in sight of your eyes. */
export class PhotoCamera {
  /** From your head to the camera. */
  private readonly offset = { x: 0, y: 0, z: 0 };
  private yaw = 0;
  private pitch = 0;
  roll = 0;
  fov = FOV.normal;

  constructor(private readonly map: GameMap) {}

  /** Starts from where the game's camera is and the way it looks. */
  start(camera: PerspectiveCamera, feet: Point, yaw: number, pitch: number): void {
    this.offset.x = camera.position.x - feet.x;
    this.offset.y = camera.position.y - feet.y - HEAD;
    this.offset.z = camera.position.z - feet.z;
    this.yaw = yaw;
    this.pitch = pitch;
    this.roll = 0;
    this.fov = camera.fov;
  }

  /** Turns by so many pixels of the mouse; slower the longer the lens. */
  look(dx: number, dy: number): void {
    const turn = TURN * (this.fov / FOV.normal);
    this.yaw -= dx * turn;
    this.pitch = clamp(this.pitch - dy * turn, -MAX_PITCH, MAX_PITCH);
  }

  tilt(by: number): void {
    this.roll = clamp(this.roll + by, -MAX_ROLL, MAX_ROLL);
  }

  zoom(by: number): void {
    this.fov = clamp(this.fov * (1 + by), FOV.min, FOV.max);
  }

  /** Flies: to the right, up and the way it looks, each −1 to 1. */
  move(right: number, up: number, ahead: number, dtSeconds: number): void {
    const by = SPEED * dtSeconds;
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const flat = Math.cos(this.pitch) * ahead;
    const { offset } = this;
    offset.x += (cos * right - sin * flat) * by;
    offset.z += (-sin * right - cos * flat) * by;
    offset.y += (up + Math.sin(this.pitch) * ahead) * by;
    const far = Math.hypot(offset.x, offset.y, offset.z);
    if (far <= REACH) return;
    for (const axis of ['x', 'y', 'z'] as const) offset[axis] *= REACH / far;
  }

  /** How far it is from you (m): what to focus on to have you sharp. */
  get distance(): number {
    return Math.hypot(this.offset.x, this.offset.y, this.offset.z);
  }

  /** Puts the camera where it is now, short of any wall between it and your head. */
  place(camera: PerspectiveCamera, feet: Point): void {
    const { offset } = this;
    const head = { x: feet.x, y: feet.y + HEAD, z: feet.z };
    const far = Math.max(this.distance, 1e-3);
    const [dx, dy, dz] = [offset.x / far, offset.y / far, offset.z / far];
    const hit = raycastMap(this.map, head.x, head.y, head.z, dx, dy, dz, far + WALL_MARGIN);
    const at = hit === undefined ? far : Math.min(far, Math.max(NEVER_NEARER, hit - WALL_MARGIN));
    camera.position.set(head.x + dx * at, head.y + dy * at, head.z + dz * at);
    camera.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
  }
}
