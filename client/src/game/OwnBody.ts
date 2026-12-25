import type { Scene } from 'three';
import {
  DEFAULT_MOVEMENT_SETTINGS,
  RISE_STEPS,
  SIM_DT,
  coverNormal,
  WEAPON_IDS,
  type BodyState,
  type LookView,
} from '@heist/shared';
import type { CharacterRig } from '../entities/CharacterRig';
import { createGun } from '../entities/GunModel';
import type { CameraFeel } from '../render/CameraFeel';
import type { RiderPose } from '../vehicles/RemoteVehicles';
import { BodyFacing } from './BodyFacing';

/** After a shot from the hip the body stays square to the crosshair this long (s). */
const GUN_UP_SECONDS = 1;
/** A punch also squares you up, but only for the swing. */
const PUNCH_FACE_SECONDS = 0.45;
/** How hard a hit shakes the view per hit point lost; a knockdown always shakes it this much. */
const JOLT_PER_HP = 0.02;
const KNOCKDOWN_JOLT = 0.8;

/** Going round a bend that pulls this hard (m/s²) leans the view as far as it goes. */
const FULL_PULL = 14;
/** A sidestep at walking pace leans it this much of that. */
const SIDESTEP_LEAN = 0.3;

/** One frame of your own player, as the game knows it. */
export interface OwnBodyFrame {
  readonly body: BodyState;
  /** Where to draw the feet (smoothed prediction). */
  readonly at: { readonly x: number; readonly y: number; readonly z: number };
  readonly alive: boolean;
  /** In a car, or looking through a scope: not drawn. */
  readonly hidden: boolean;
  readonly aiming: boolean;
  readonly yaw: number;
  readonly pitch: number;
  /** On a motorbike: where you sit. */
  readonly seat?: RiderPose | undefined;
  /** In any vehicle: how fast it goes (m/s, and 0 to 1 of its top speed) and which way it points. */
  readonly drive?:
    { readonly speed: number; readonly pace: number; readonly yaw: number } | undefined;
}

/**
 * Your own body on screen: which way it faces, what it holds, how it falls and gets up, and what
 * the camera feels of it. Everyone else's is RemotePlayers.
 * Pattern: Facade — Why: the game loop says what happened to you (shot, hit, punch, frame) and need
 * not know that it takes a rig, a facing and a camera to show it.
 */
export class OwnBody {
  private readonly facing: BodyFacing;
  private weapon = 0;
  private gunUpLeft = 0;
  private down = false;
  private hp = 0;
  private look: LookView = {};
  private carrying = false;
  private carYaw: number | undefined;

  constructor(
    scene: Scene,
    private worn: CharacterRig,
    private readonly feel: CameraFeel,
    startYaw: number,
    /** Added to the facing, to inspect poses from the side (?turn). */
    private readonly extraTurn = 0,
  ) {
    this.facing = new BodyFacing(startYaw);
    scene.add(worn.object);
  }

  get rig(): CharacterRig {
    return this.worn;
  }

  /** Another person's body from now on: the one everybody else sees you as. */
  become(rig: CharacterRig): void {
    const old = this.worn.object;
    rig.object.position.copy(old.position);
    rig.object.rotation.copy(old.rotation);
    old.parent?.add(rig.object);
    old.removeFromParent();
    this.worn.dispose?.();
    this.worn = rig;
    const { weapon } = this;
    this.weapon = 0;
    this.hold(weapon);
    rig.setLook?.(this.look);
    rig.setCarrying(this.carrying);
    if (this.down) rig.collapse?.(true);
  }

  get yaw(): number {
    return this.facing.yaw;
  }

  /** The gun in hand, by its wire number (0 = none). */
  hold(weapon: number): void {
    if (weapon === this.weapon) return;
    this.weapon = weapon;
    const id = WEAPON_IDS[weapon - 1];
    this.rig.holdItem(id ? createGun(id) : undefined);
  }

  get held(): number {
    return this.weapon;
  }

  setLook(look: LookView): void {
    this.look = look;
    this.rig.setLook?.(look);
  }

  setCarrying(carrying: boolean): void {
    this.carrying = carrying;
    this.rig.setCarrying(carrying);
  }

  /** Your own shot: the gun comes up, and the camera is pushed back by its recoil (rad). */
  fired(recoil: number): void {
    this.rig.fired();
    this.gunUpLeft = GUN_UP_SECONDS;
    this.feel.recoil(recoil);
  }

  /** The phone is in your hands, or back in your pocket (45.2). */
  setPhone(out: boolean): void {
    this.rig.phone?.(out);
  }

  /** Changing the magazine, or done. */
  reloading(changing: boolean): void {
    this.rig.reload?.(changing);
  }

  punched(): void {
    this.rig.punch?.();
    this.gunUpLeft = Math.max(this.gunUpLeft, PUNCH_FACE_SECONDS);
  }

  /** Somebody's shot or fist found you. */
  hit(): void {
    this.rig.flinch?.();
  }

  /** Your health as the server has it: losing some shakes the view. */
  health(hp: number): void {
    if (hp < this.hp) this.feel.jolt((this.hp - hp) * JOLT_PER_HP);
    this.hp = hp;
  }

  update(frame: OwnBodyFrame, dtSeconds: number): void {
    const { rig } = this;
    const { body } = frame;
    this.gunUpLeft = Math.max(0, this.gunUpLeft - dtSeconds);
    if (frame.aiming) rig.raise();
    this.fall(frame.alive, body.down);
    rig.object.visible = frame.alive && !frame.hidden;
    const { seat } = frame;
    const at = seat ?? frame.at;
    rig.object.position.set(at.x, at.y, at.z);
    rig.ride?.(seat?.grip);
    // On the ground you lie the way you fell.
    const gunUp = frame.aiming || this.gunUpLeft > 0;
    // In cover the back is to the wall: the body faces straight out until the gun comes up.
    const out = body.cover > 0 && !gunUp ? coverNormal(body.cover) : undefined;
    if (!this.down)
      this.facing.update(
        {
          vx: body.vx,
          vz: body.vz,
          aimYaw: out ? Math.atan2(-out.x, -out.z) : frame.yaw,
          aiming: gunUp || out !== undefined,
        },
        dtSeconds,
      );
    rig.object.rotation.y = (seat?.yaw ?? this.facing.yaw) + this.extraTurn;
    rig.setAimPitch(frame.pitch);
    rig.setGaze?.(frame.yaw - rig.object.rotation.y);
    const speed = Math.hypot(body.vx, body.vz);
    rig.update(
      {
        speed: seat ? 0 : speed,
        crouching: seat !== undefined || body.crouching,
        onGround: seat !== undefined || body.onGround,
        heading: seat ? 0 : this.facing.heading,
        lean: seat?.lean ?? this.facing.lean,
      },
      dtSeconds,
    );
    const { walkSpeed, sprintSpeed } = DEFAULT_MOVEMENT_SETTINGS;
    const running = frame.aiming ? 0 : (speed - walkSpeed) / (sprintSpeed - walkSpeed);
    const { drive } = frame;
    if (drive) {
      // The last stretch to top speed is what widens the view from a car.
      const pace = (drive.pace - 0.5) * 2;
      this.feel.update({ pace, side: this.bend(drive, dtSeconds) }, dtSeconds);
      return;
    }
    this.carYaw = undefined;
    const sideways = body.vx * Math.cos(frame.yaw) - body.vz * Math.sin(frame.yaw);
    this.feel.update(
      {
        pace: running,
        walk: speed,
        onGround: body.onGround,
        rise: body.vy,
        side: (sideways / walkSpeed) * SIDESTEP_LEAN,
        aiming: frame.aiming,
      },
      dtSeconds,
    );
  }

  /** How hard a car goes round a bend: −1 (to the left) to 1. */
  private bend(drive: { speed: number; yaw: number }, dtSeconds: number): number {
    const before = this.carYaw ?? drive.yaw;
    this.carYaw = drive.yaw;
    if (dtSeconds <= 0) return 0;
    const turn = Math.atan2(Math.sin(drive.yaw - before), Math.cos(drive.yaw - before));
    return (-(turn / dtSeconds) * drive.speed) / FULL_PULL;
  }

  private fall(alive: boolean, stepsDown: number): void {
    if (!alive) {
      this.rig.stand?.();
      this.down = false;
      return;
    }
    const down = stepsDown > RISE_STEPS;
    if (down === this.down) return;
    this.down = down;
    if (!down) this.rig.rise?.(RISE_STEPS * SIM_DT);
    else {
      this.rig.collapse?.(true);
      this.feel.jolt(KNOCKDOWN_JOLT);
    }
  }
}
