import type { Object3D, Vector3 } from 'three';
import type { LookView, Person, Uniform } from '@heist/shared';
import type { AnimationName, MotionState } from './animation';
import type { Floor } from './FootPlant';
import type { Blow } from './ragdoll/Blows';
import type { RagdollWorld } from './ragdoll/Ragdoll';
import type { Grip } from './RidingReach';

/** Where a gun that is up is, in the world. */
export interface GunPlace {
  /** The end of the barrel, where the cases come out, and the way the barrel points. */
  readonly muzzle: Vector3;
  readonly breech: Vector3;
  readonly way: Vector3;
}

/**
 * What the game needs from a player's body: something to put in the scene and
 * a way to pose it from motion. The procedural placeholder and the glTF human
 * both implement it, so the rest of the client does not care which is loaded.
 * Pattern: Strategy — Why: swapping the character model is one factory change.
 */
export interface CharacterRig {
  readonly object: Object3D;
  /** Clip currently chosen (debugging and tests). */
  readonly animation: AnimationName;
  /** Puts an object in the right hand (a gun), replacing what was there; undefined empties the hand. */
  holdItem(item: Object3D | undefined): void;
  /** This player just fired: a soldier draws, aims and kicks (rigs without the animation ignore it). */
  fired(): void;
  /** Whether a shot went off since this was last asked (the flash is showing). */
  takeShot?(): boolean;
  /** Fills in where the gun is; false while it is not up. */
  gunPlace?(into: GunPlace): boolean;
  /** Aiming down the sights: keep the gun up while this is called, without firing. */
  raise(): void;
  /** Shows or hides the cash bag this player carries. */
  setCarrying(carrying: boolean): void;
  /** Where the player aims up or down (radians, positive up), so a drawn gun points there. */
  setAimPitch(pitch: number): void;
  /** Which way they look, away from where the body faces (rad, positive left): the head follows. */
  setGaze?(yaw: number): void;
  /** The ground their feet are to stand on; without one it is flat. */
  standOn?(floor: Floor): void;
  /** Far from the camera: draw the light version of the body, if the rig has one. */
  setFar(far: boolean): void;
  /** Wears an earned cosmetic look (shirt colour, mask); an empty look takes everything off (Phase 26.3). */
  setLook?(look: LookView): void;
  /** Took a hit: the upper body flinches (rigs without the animation ignore it). */
  flinch?(): void;
  /** Changing the magazine, while true: the gun dips to the other hand (rigs without the animation ignore it). */
  reload?(changing: boolean): void;
  /** Throws a punch (rigs without the animation ignore it). */
  punch?(): void;
  /** Sits on a motorbike and holds on there; undefined is off it (rigs without the animation ignore it). */
  ride?(grip: Grip | undefined): void;
  /** Takes out the phone, or puts it away (rigs without the animation ignore it). */
  phone?(out: boolean): void;
  /** Falls and stays down until `stand` or `rise`; `quick` is a knockdown rather than a death. */
  collapse?(quick?: boolean): void;
  /** Goes limp and falls over whatever is there, for good (rigs without the bones ignore it and say so). */
  letGo?(world: RagdollWorld, velocity: Vector3, blow?: Blow): boolean;
  /** Gets up from the ground over this many seconds. */
  rise?(seconds: number): void;
  /** Back on their feet at once (a respawn). */
  stand?(): void;
  update(motion: MotionState, dtSeconds: number): void;
  /** Gone for good: frees what only this body holds on the graphics card (rigs without any leave it out). */
  dispose?(): void;
}

/** Whose body it is to be, where that is known. */
export interface BodyWish {
  /** Guards and officers come in this, if there is a body for it. */
  readonly uniform?: Uniform | undefined;
  /** The person a player chose to be. */
  readonly person?: Person | undefined;
}

/** Builds a body for a player; without a wish, `seed` picks one so that players look different. */
export type CharacterFactory = (seed: number, wish?: BodyWish) => CharacterRig;
