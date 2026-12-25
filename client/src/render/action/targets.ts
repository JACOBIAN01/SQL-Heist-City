import type { Object3D } from 'three';
import type { Vec3 } from '@heist/shared';
import type { Stuff } from './stuff';

/** A sheet of glass that can break. */
export interface Pane {
  /** The same for every bullet that strikes it. */
  readonly key: string;
  /** Its middle, the way along it, and out of it (level). */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly ax: number;
  readonly az: number;
  readonly nx: number;
  readonly nz: number;
  readonly wide: number;
  readonly tall: number;
  readonly colour: number;
  /** Bullets it takes before it falls out. */
  readonly holds: number;
  /** False when what it sits in shows its own splinters (a car, whose windows are bent). */
  readonly flat: boolean;
  readonly broken: boolean;
  /** Takes the glass out, or puts it back in. */
  setBroken(broken: boolean): void;
  /** It has its first hole. */
  crack?(): void;
}

/** Where a bullet meets what you see, rather than the plain box the server knows. */
export interface Struck {
  readonly far: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly stuff: Stuff;
  readonly pane?: Pane;
  /** What the hole moves along with. */
  readonly rider?: Object3D;
}

/**
 * Something bullets can strike, as it is drawn.
 * Pattern: Strategy — Why: houses, shop fronts and cars keep their shapes in quite different ways;
 * whoever shows a hit only asks each of them where the bullet meets it.
 */
export interface Target {
  /** The first thing on the way `from` … `reach` metres along `way` (unit length). */
  strike(from: Vec3, way: Vec3, reach: number): Struck | undefined;
  /** Whole panes within `radius` of a blast. */
  panesNear(at: Vec3, radius: number): Pane[];
}
