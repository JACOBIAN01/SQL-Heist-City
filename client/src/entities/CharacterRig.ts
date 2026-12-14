import type { Object3D } from 'three';
import type { LookView, Uniform } from '@heist/shared';
import type { AnimationName, MotionState } from './animation';
import type { Grip } from './RidingReach';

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
  /** Aiming down the sights: keep the gun up while this is called, without firing. */
  raise(): void;
  /** Shows or hides the cash bag this player carries. */
  setCarrying(carrying: boolean): void;
  /** Where the player aims up or down (radians, positive up), so a drawn gun points there. */
  setAimPitch(pitch: number): void;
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
  /** Gets up from the ground over this many seconds. */
  rise?(seconds: number): void;
  /** Back on their feet at once (a respawn). */
  stand?(): void;
  update(motion: MotionState, dtSeconds: number): void;
}

/**
 * Builds a body for a player; `seed` picks the outfit/skin so players look different. Guards and
 * officers come in `uniform`, if there is a body for it.
 */
export type CharacterFactory = (seed: number, uniform?: Uniform) => CharacterRig;
