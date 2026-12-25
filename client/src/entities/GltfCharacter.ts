import type { AnimationAction } from 'three';
import {
  AnimationMixer,
  LoopOnce,
  Vector3,
  Quaternion,
  Color,
  Group,
  MeshStandardMaterial,
  SkinnedMesh,
  type AnimationClip,
  type Material,
  type Mesh,
  type Object3D,
  type Texture,
} from 'three';
import type { MeshStandardNodeMaterial, Node } from 'three/webgpu';
import { attribute, Fn, materialColor, select, varying, vec4 } from 'three/tsl';
import { ShapedStandardMaterial, wornColour } from '../render/shapedMaterials';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  legsFor,
  selectAnimation,
  type AnimationName,
  type AnimationThresholds,
  type MotionState,
} from './animation';
import { armClip, splitClip } from './aimLayers';
import { ArmReach } from './ArmReach';
import { FootPlant, type Floor } from './FootPlant';
import { Gaze } from './Gaze';
import type { Blow } from './ragdoll/Blows';
import type { RagdollWorld } from './ragdoll/Ragdoll';
import { canFall, RagdollPose } from './ragdoll/RagdollPose';
import { RidingReach, type Grip } from './RidingReach';
import { CarriedBag } from './CarriedBag';
import { createPhone } from './PhoneModel';
import { GunHandling } from './GunHandling';
import type { LookView } from '@heist/shared';
import { createMask } from './masks';
import { DressedLook } from './DressedLook';
import type { CharacterRig, GunPlace } from './CharacterRig';
import { FLASH_NAME } from './GunModel';

/** What makes one player look different from another. */
export interface Look {
  readonly shirt: number;
  readonly trousers: number;
  readonly shoes: number;
  /** Replaces the baked-in (dark) skin texture, e.g. a lighter skin tone. */
  readonly skin?: Texture;
}

/** Name suffix of the light, far-distance meshes in a character file (tools/characters/build-lod.mjs). */
export const LOD_SUFFIX = '_LOD';

/** Which clip in the animation file plays for each state. */
export const CLIP_FOR: Readonly<Record<AnimationName, string>> = {
  idle: 'Idle_Loop',
  walk: 'Walk_Loop',
  jog: 'Jog_Fwd_Loop',
  sprint: 'Sprint_Loop',
  crouch: 'Crouch_Idle_Loop',
  crouchWalk: 'Crouch_Fwd_Loop',
  air: 'Jump_Loop',
};

/** Arms for a small gun, and what a hand on a handlebar or round a phone falls back on. */
const PISTOL_AIM = 'Pistol_Idle_Loop';
/** Arms for a gun held in both hands and the seat of a motorbike: only some character files have them. */
const LONG_GUN_AIM = 'Rifle_Idle_Loop';
const SEATED = 'Driving_Loop';
const SMALL_GUN = 'gun-pistol';
/** Where the left wrist goes on a long gun (gun space: grip at the origin, muzzle toward −z). */
const FOREGRIP = new Vector3(-0.035, -0.06, -0.2);

/**
 * Ground speed (m/s) each locomotion clip was authored for. Playing a clip
 * faster or slower than that keeps the feet from sliding over the ground.
 */
const NOMINAL_SPEED: Partial<Record<AnimationName, number>> = {
  walk: 1.4,
  jog: 3.6,
  sprint: 5.6,
  crouchWalk: 1.6,
};
const MIN_SCALE = 0.6;
const MAX_SCALE = 1.6;
const CROSSFADE_SECONDS = 0.15;
/** How fast the legs swing round to a new direction (1/s). */
const LEG_TURN_RATE = 12;
/** One-off moves laid over the running ones: how fast they blend in and out (s). */
const OVERLAY_FADE_SECONDS = 0.08;
/** Falls at least this long (s) end in a visible landing; a step off a kerb does not. */
const LANDING_AFTER_SECONDS = 0.35;
const UP = new Vector3(0, 1, 0);
/** A knockdown falls faster than a death (the clip was made for the latter). */
const KNOCKDOWN_RATE = 2.4;
/** A punch: how long the arm is out (s), in and back included. */
const PUNCH_SECONDS = 0.26;
const PUNCH_WEIGHT = 8;

/** How long a soldier stays at the ready after the last shot before lowering the gun. */
const AIM_HOLD_SECONDS = 2;
/** After the aim button is let go, the gun stays up this long. */
const RAISE_HOLD_SECONDS = 0.3;
/** Arms come up a little faster than the gun travels, so the hands meet it. */
const DRAW_FADE_SECONDS = 0.25;
const LOWER_FADE_SECONDS = 0.4;
/** A muzzle flash lasts about one frame at 30 fps: long enough to see, short enough not to linger. */
const FLASH_SECONDS = 0.04;
/** Where the bones are when the rig has none (the test stand-ins): upper back and right hand at the ready. */
const FALLBACK_BACK = new Vector3(0, 1.4, 0.05);
const FALLBACK_HAND = new Vector3(0.15, 1.45, -0.4);
const FALLBACK_LEFT_HAND = new Vector3(-0.3, 0.85, 0);
const FALLBACK_HIP = new Vector3(0, 0.95, 0);

/**
 * A rigged human (Quaternius, CC0) driven by shared animation clips.
 * The body arrives as separate skin / shirt / trousers / shoes parts, so each
 * player gets their own recoloured materials without a new model or texture.
 * Pattern: Strategy (CharacterRig) — Why: same interface as the placeholder
 * boxes, so the game logic is untouched by which one is used.
 */
/** The head bone of the character files, and where the head's centre and facing are in its space. */
const HEAD_BONE = 'Head';
// In that space +y is up and +z is forward (masks are built facing −z, so they turn half a circle),
// and the human head is smaller than the placeholder's 0.26 m box.
const HEAD_CENTRE = new Vector3(0, 0.1, 0.015);
const HEAD_FACING = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
const HEAD_SCALE = 0.68;

export class GltfCharacter implements CharacterRig {
  readonly object = new Group();
  animation: AnimationName = 'idle';
  private readonly mixer: AnimationMixer;
  private current: AnimationAction | undefined;
  private started = false;
  private readonly model: Object3D;
  private legTurn = 0;
  private airTime = 0;
  private down: AnimationAction | undefined;
  private rising = false;
  private riseLeft = 0;
  private punchSide: 'l' | 'r' = 'l';
  private punching: { readonly action: AnimationAction; left: number } | undefined;
  private readonly overlays = new Map<string, AnimationAction>();
  /** The spine as the animation left it. The mixer skips bones whose value did not change, so the twist must be undone by hand. */
  private readonly spineRest = new Quaternion();
  private twisted = false;
  private readonly twist = new Quaternion();
  private readonly parentTurn = new Quaternion();
  private readonly rootTurn = new Quaternion();
  private readonly actions = new Map<string, AnimationAction>();
  private readonly splits = new Map<string, ReturnType<typeof splitClip>>();

  constructor(
    template: Object3D,
    private readonly clips: ReadonlyMap<string, AnimationClip>,
    look: Look,
    private readonly thresholds: AnimationThresholds,
  ) {
    // The model faces +z; the game's "forward" at yaw 0 is −z.
    const model = clone(template);
    this.model = model;
    model.rotation.y = Math.PI;
    this.object.add(model);
    this.object.add(this.bag.object);
    model.traverse((n) => {
      if (n.name) this.bones.set(n.name, n);
    });
    this.mixer = new AnimationMixer(model);
    const [upper, lower, hand] = ['upperarm_l', 'lowerarm_l', 'hand_l'].map((b) =>
      this.bones.get(b),
    );
    if (upper && lower && hand && clips.has(LONG_GUN_AIM))
      this.support = new ArmReach(upper, lower, hand);
    if (clips.has(SEATED)) this.holding = RidingReach.of(this.bones);
    this.feet = FootPlant.of(this.bones);
    this.gaze = Gaze.of(this.bones);

    this.dressed = DressedLook.of(model);
    const own = new Map<Material, Material>();
    model.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      // The character file carries a light copy of body and hair (`*_LOD`), skinned to the same skeleton.
      if (mesh.name.endsWith(LOD_SUFFIX)) {
        this.farMeshes.push(mesh);
        mesh.visible = false;
      } else this.nearMeshes.push(mesh);
      // Eyes are tiny: skip them in the shadow pass (one draw call less per player).
      mesh.castShadow = !/Eyes/.test((mesh.material as Material).name);
      mesh.frustumCulled = false; // skinned bounds do not follow the animation
      mesh.material = this.styled(mesh.material as Material, look, own);
    });
  }

  private clothing: ReturnType<typeof applyClothing> | undefined;
  private ownShirt = 0;
  /** Instead of `clothing`, for a person in real clothes. */
  private readonly dressed: DressedLook | undefined;
  private mask: Object3D | undefined;
  private held: Object3D | undefined;
  private readonly nearMeshes: Object3D[] = [];
  private readonly farMeshes: Object3D[] = [];
  private far = false;
  private readonly bones = new Map<string, Object3D>();
  private aimArms: AnimationAction | undefined;
  private aiming = false;
  private riding = false;
  private grip: Grip | undefined;
  /** Hands on the handlebar; like `support`, only where a clip sits the body down on the seat. */
  private readonly holding: RidingReach | undefined;
  private readonly feet: FootPlant | undefined;
  private floor: Floor | undefined;
  private readonly gaze: Gaze | undefined;
  private lookYaw = 0;
  private lookPitch = 0;
  private texting = false;
  private phoneModel: Object3D | undefined;
  /** The left hand on a long gun; only for characters whose arms are posed for one. */
  private readonly support: ArmReach | undefined;
  private readonly foregrip = new Vector3();
  private aimTimer = 0;
  /** Nobody is in this body any more: it lies where gravity left it. */
  private ragdoll: RagdollPose | undefined;
  /** Arms posed for the gun in use rather than for the handlebar. */
  private armed = false;
  private readonly gun = new GunHandling();
  private flashLeft = 0;
  private shotFresh = false;
  private readonly backAt = new Vector3();
  private readonly bag = new CarriedBag();
  private readonly leftHandAt = new Vector3();
  private readonly hipAt = new Vector3();
  private readonly handAt = new Vector3();

  /** True while the soldier is at the ready (for tests and debugging). */
  get isAiming(): boolean {
    return this.aiming;
  }

  /** Where the gun is: on the sling or at the shoulder (half-way through a draw counts as the hand). */
  get gunIn(): 'back' | 'hand' {
    return this.gun.drawn ? 'hand' : 'back';
  }

  holdItem(item: Object3D | undefined): void {
    this.held?.removeFromParent();
    this.held = item;
    this.shotFresh = false;
    if (!item) {
      if (this.aiming) this.setAiming(this.riding || this.texting);
      return;
    }
    // The gun is placed in character space every frame (see GunHandling), not parented to a bone.
    this.object.add(item);
    if (this.aiming) this.playArms();
    this.poseGun();
  }

  private get flash(): Object3D | undefined {
    return this.held?.getObjectByName(FLASH_NAME);
  }

  setCarrying(carrying: boolean): void {
    this.bag.visible = carrying;
    if (carrying) this.poseGun();
  }

  /** For tests and debugging. */
  get carriedBag(): CarriedBag {
    return this.bag;
  }

  setAimPitch(pitch: number): void {
    this.gun.setPitch(pitch);
    this.lookPitch = pitch;
  }

  setGaze(yaw: number): void {
    this.lookYaw = yaw;
  }

  standOn(floor: Floor): void {
    this.floor = floor;
  }

  /** Swaps to the light body (~1.5k triangles instead of ~5k) far away; no-op for files without one. */
  setFar(far: boolean): void {
    if (far === this.far || this.farMeshes.length === 0) return;
    this.far = far;
    for (const m of this.nearMeshes) m.visible = !far;
    for (const m of this.farMeshes) m.visible = far;
  }

  /** Whether the light body is showing (for tests and debugging). */
  get isFar(): boolean {
    return this.far;
  }

  /** The player just fired: draw the gun if it is slung, bring it up, and take the recoil. */
  fired(): void {
    if (!this.held) return;
    this.aimTimer = AIM_HOLD_SECONDS;
    if (!this.aiming) this.setAiming(true);
    this.gun.fire();
    this.flashLeft = FLASH_SECONDS;
    this.shotFresh = true;
  }

  takeShot(): boolean {
    // A shot from the sling goes off, to the eye, when the gun is up.
    if (!this.shotFresh || !this.gun.drawn) return false;
    this.shotFresh = false;
    return true;
  }

  gunPlace({ muzzle, breech, way }: GunPlace): boolean {
    const gun = this.held;
    const flash = this.flash;
    if (!gun || !flash || !this.gun.drawn) return false;
    flash.updateWorldMatrix(true, false);
    flash.getWorldPosition(muzzle);
    gun.localToWorld(breech.set(0.02, flash.position.y, -0.06));
    way.set(0, 0, -1).transformDirection(gun.matrixWorld);
    return true;
  }

  /** Aim button held: the gun comes up and stays up a moment after it is let go. */
  raise(): void {
    if (!this.held) return;
    this.aimTimer = Math.max(this.aimTimer, RAISE_HOLD_SECONDS);
    if (!this.aiming) this.setAiming(true);
  }

  reload(changing: boolean): void {
    this.gun.changing = changing && this.held !== undefined;
    if (changing) this.raise();
  }

  ride(grip: Grip | undefined): void {
    const on = grip !== undefined;
    this.grip = grip;
    if (this.holding) this.model.position.z = grip ? -grip.forward : 0;
    if (on === this.riding) return;
    this.riding = on;
    if (this.aiming) this.playArms();
    this.play(this.animation);
    // The two-handed aim, without a gun, is just how arms reach a handlebar.
    this.setAiming(on || this.texting || this.aimTimer > 0);
  }

  phone(out: boolean): void {
    if (out === this.texting) return;
    this.texting = out;
    if (out && !this.phoneModel) this.object.add((this.phoneModel = createPhone()));
    // Two hands held out in front is also how a phone is held; a gun that is up keeps the hands.
    this.setAiming(out || this.riding || this.aimTimer > 0);
  }

  private setAiming(on: boolean): void {
    if (on === this.aiming) return;
    this.aiming = on;
    // Legs keep their locomotion; arms and torso come from (or leave) the aiming clip.
    this.play(this.animation);
    if (on) this.playArms();
    else {
      this.aimArms?.fadeOut(LOWER_FADE_SECONDS);
      this.aimArms = undefined;
    }
  }

  /** Arms up the way that suits what they reach for. */
  private playArms(): void {
    const longGun = this.held !== undefined && this.held.name !== SMALL_GUN;
    this.armed = this.held !== undefined && this.aimTimer > 0;
    const wanted =
      this.riding && !this.armed ? SEATED : longGun && !this.texting ? LONG_GUN_AIM : PISTOL_AIM;
    const arms = this.upperAction(this.clips.has(wanted) ? wanted : PISTOL_AIM);
    if (arms === this.aimArms) return;
    this.aimArms?.fadeOut(DRAW_FADE_SECONDS);
    this.aimArms = arms?.reset().fadeIn(DRAW_FADE_SECONDS).play();
  }

  /** Puts the gun where GunHandling says, using where the upper back and right hand are this frame. */
  private poseGun(): void {
    const item = this.held;
    const phone = this.phoneModel;
    if (phone) phone.visible = this.texting && !this.riding && !this.down && !this.gun.drawn;
    if (!item && !this.bag.visible && !phone?.visible) return;
    const spine = this.bones.get('spine_03');
    const hand = this.bones.get('hand_r');
    const leftHand = this.bones.get('hand_l');
    const pelvis = this.bones.get('pelvis');
    if (spine && hand && leftHand && pelvis) {
      this.object.updateWorldMatrix(true, true);
      this.object.worldToLocal(spine.getWorldPosition(this.backAt));
      this.object.worldToLocal(hand.getWorldPosition(this.handAt));
      this.object.worldToLocal(leftHand.getWorldPosition(this.leftHandAt));
      this.object.worldToLocal(pelvis.getWorldPosition(this.hipAt));
    } else {
      this.backAt.copy(FALLBACK_BACK);
      this.handAt.copy(FALLBACK_HAND);
      this.leftHandAt.copy(FALLBACK_LEFT_HAND);
      this.hipAt.copy(FALLBACK_HIP);
    }
    if (item) {
      this.gun.pose(item, this.backAt, this.handAt);
      if (this.support && item.name !== SMALL_GUN && !this.riding && !this.down) {
        item.updateWorldMatrix(false, false);
        this.support.apply(item.localToWorld(this.foregrip.copy(FOREGRIP)), this.gun.grip);
      }
    }
    if (phone?.visible) phone.position.lerpVectors(this.handAt, this.leftHandAt, 0.4).y += 0.06;
    // Hands on the gun: the bag goes onto its strap; otherwise it swings from the left hand.
    if (this.bag.visible)
      this.bag.pose(this.leftHandAt, this.hipAt, this.backAt, item ? this.gun.blend * 2 : 0);
  }

  /** An action that plays only the upper-body tracks of a clip; undefined if the clip is missing. */
  private upperAction(clipName: string): AnimationAction | undefined {
    const clip = this.clips.get(clipName);
    return clip ? this.mixer.clipAction(this.splitOf(clip).upper) : undefined;
  }

  private splitOf(clip: AnimationClip) {
    let pair = this.splits.get(clip.name);
    if (!pair) this.splits.set(clip.name, (pair = splitClip(clip)));
    return pair;
  }

  flinch(): void {
    if (!this.down) this.overlay('Hit_Chest', 'upper');
  }

  punch(): void {
    if (this.down || this.aiming) return;
    const clip = this.clips.get(PISTOL_AIM);
    if (!clip) return;
    // Left, right, left…
    this.punchSide = this.punchSide === 'r' ? 'l' : 'r';
    const key = `punch:${this.punchSide}`;
    let action = this.overlays.get(key);
    if (!action) {
      action = this.mixer.clipAction(armClip(clip, this.punchSide));
      this.overlays.set(key, action);
    }
    // Weighs far more than the running arm it is laid over, so the fist really goes out.
    action.reset().setEffectiveWeight(PUNCH_WEIGHT).fadeIn(OVERLAY_FADE_SECONDS).play();
    this.punching = { action, left: PUNCH_SECONDS };
  }

  private endPunch(dtSeconds: number): void {
    if (!this.punching) return;
    this.punching.left -= dtSeconds;
    if (this.punching.left > 0) return;
    this.punching.action.fadeOut(PUNCH_SECONDS / 2);
    this.punching = undefined;
  }

  rise(seconds: number): void {
    if (!this.down || this.rising) return;
    // The fall, played backwards.
    this.rising = true;
    this.down.paused = false;
    this.down.setEffectiveTimeScale(-Math.max(0.1, this.down.time) / Math.max(0.1, seconds));
    this.riseLeft = seconds;
  }

  collapse(quick = false): void {
    const clip = this.clips.get('Death01');
    if (this.rising) this.stand();
    if (this.down || !clip) return;
    if (this.aiming) this.setAiming(false);
    this.down = this.mixer.clipAction(clip);
    this.down.setLoop(LoopOnce, 1);
    this.down.clampWhenFinished = true;
    this.down.reset().setEffectiveTimeScale(quick ? KNOCKDOWN_RATE : 1);
    this.down.fadeIn(OVERLAY_FADE_SECONDS).play();
    this.current?.fadeOut(OVERLAY_FADE_SECONDS);
    for (const action of this.overlays.values()) action.stop();
  }

  letGo(world: RagdollWorld, velocity: Vector3, blow?: Blow): boolean {
    if (!canFall(this.bones)) return false;
    this.ragdoll = new RagdollPose(this.object, this.bones, world, velocity, blow);
    return true;
  }

  stand(): void {
    if (!this.down) return;
    this.down.stop();
    this.down = undefined;
    this.rising = false;
    this.started = false;
  }

  /** True while the body lies on the ground (for tests and debugging). */
  get isDown(): boolean {
    return this.down !== undefined;
  }

  /** Plays one part of a clip once on top of whatever the body is doing. */
  private overlay(clipName: string, part: 'upper' | 'lower'): void {
    const clip = this.clips.get(clipName);
    if (!clip) return;
    const key = `${clipName}:${part}`;
    let action = this.overlays.get(key);
    if (!action) {
      action = this.mixer.clipAction(this.splitOf(clip)[part]);
      action.setLoop(LoopOnce, 1);
      this.overlays.set(key, action);
    }
    action.reset().fadeIn(OVERLAY_FADE_SECONDS).play();
  }

  /** Advances the animation from an untwisted spine. */
  private animate(dtSeconds: number): void {
    this.holding?.undo();
    if (this.twisted) this.bones.get('spine_01')?.quaternion.copy(this.spineRest);
    this.twisted = false;
    this.support?.undo();
    this.gaze?.undo();
    this.feet?.undo();
    this.mixer.update(dtSeconds);
  }

  /** Legs toward the way the body travels, chest and arms still where it faces. */
  private turnLegs(target: number, lean: number, dtSeconds: number): void {
    this.legTurn += (target - this.legTurn) * (1 - Math.exp(-LEG_TURN_RATE * dtSeconds));
    if (Math.abs(this.legTurn) < 1e-4) this.legTurn = 0;
    this.model.rotation.y = Math.PI + this.legTurn;
    // Positive leans left (toward −x), the inside of a left turn.
    this.object.rotation.z = lean;
    const spine = this.bones.get('spine_01');
    if (this.legTurn === 0 || !spine?.parent) return;
    this.spineRest.copy(spine.quaternion);
    this.twisted = true;
    // Turn the spine back about the body's upright axis, whatever way the rig's own axes point.
    this.object.updateWorldMatrix(true, true);
    this.object.getWorldQuaternion(this.rootTurn).invert();
    spine.parent.getWorldQuaternion(this.parentTurn).premultiply(this.rootTurn);
    this.twist.setFromAxisAngle(UP, -this.legTurn).multiply(this.parentTurn);
    spine.quaternion.premultiply(this.twist.premultiply(this.parentTurn.invert()));
  }

  update(motion: MotionState, dtSeconds: number): void {
    if (this.ragdoll) {
      this.ragdoll.update(dtSeconds);
      this.poseGun();
      return;
    }
    if (this.rising) {
      this.riseLeft -= dtSeconds;
      if (this.riseLeft <= 0) this.stand();
    }
    if (this.down) {
      this.animate(dtSeconds);
      this.turnLegs(0, 0, dtSeconds);
      this.poseGun();
      return;
    }
    this.endPunch(dtSeconds);
    if (motion.onGround) {
      if (this.airTime >= LANDING_AFTER_SECONDS) this.overlay('Jump_Land', 'lower');
      this.airTime = 0;
    } else this.airTime += dtSeconds;
    const legs = legsFor(motion.heading ?? 0);
    const next = selectAnimation(motion, this.thresholds);
    if (next !== this.animation || !this.started) this.play(next);
    this.animation = next;
    const nominal = NOMINAL_SPEED[next];
    if (this.current && nominal) {
      this.current.setEffectiveTimeScale(
        Math.min(MAX_SCALE, Math.max(MIN_SCALE, motion.speed / nominal)) *
          (legs.backwards ? -1 : 1),
      );
    }
    if (this.aiming) {
      this.aimTimer -= dtSeconds;
      if (this.aimTimer <= 0 && !this.riding && !this.texting) this.setAiming(false);
      // Off the handlebar to shoot, and back on it.
      else if (this.riding && this.armed !== (this.held !== undefined && this.aimTimer > 0))
        this.playArms();
    }
    this.gun.update(dtSeconds, this.aiming && this.aimTimer > 0);
    // Only once the gun is up: a flash from the sling would be wrong, so the first one waits for it.
    const { flash } = this;
    if (flash?.visible) this.flashLeft = Math.max(0, this.flashLeft - dtSeconds);
    if (flash) flash.visible = this.flashLeft > 0 && this.gun.drawn;
    this.animate(dtSeconds);
    this.turnLegs(legs.turn, motion.lean ?? 0, dtSeconds);
    if (this.grip) this.holding?.apply(this.object, this.grip, this.held ? this.gun.blend : 0);
    // From afar nobody sees where feet and eyes are.
    if (this.far || this.riding || !this.floor) this.feet?.reset();
    else this.feet?.apply(this.object, this.floor, motion.onGround, motion.speed, dtSeconds);
    if (!this.far) {
      // Down the sights the head is already behind the gun.
      const share = this.texting ? 0 : this.aiming && !this.riding ? 0.35 : 1;
      this.gaze?.apply(this.object, this.lookYaw, this.lookPitch, share, dtSeconds);
    }
    this.poseGun();
  }

  private play(name: AnimationName): void {
    const seated = this.riding ? this.clips.get(SEATED) : undefined;
    const full = seated ?? this.clips.get(CLIP_FOR[name]);
    if (!full) return;
    // While aiming only the legs come from locomotion; the aim clip owns the upper body.
    const clip = this.aiming ? this.splitOf(full).lower : full;
    let action = this.actions.get(clip.name);
    if (!action) {
      action = this.mixer.clipAction(clip);
      this.actions.set(clip.name, action);
    }
    action.setEffectiveTimeScale(1);
    if (this.current && this.current !== action) {
      action.reset().fadeIn(CROSSFADE_SECONDS).play();
      this.current.fadeOut(CROSSFADE_SECONDS);
    } else {
      action.reset().play();
    }
    this.current = action;
    this.started = true;
  }

  /**
   * Per-player copy of the body material. The body is one mesh (one draw call);
   * a per-vertex region code (skin / shirt / trousers / shoes) lets the shader
   * paint each region with this player's colours. Hair and eyes stay shared.
   */
  private styled(material: Material, look: Look, own: Map<Material, Material>): Material {
    if (material.name !== 'body' || !(material instanceof MeshStandardMaterial)) return material;
    let copy = own.get(material);
    if (!copy) {
      const body = ShapedStandardMaterial.from(material);
      if (look.skin) body.map = look.skin;
      this.clothing = applyClothing(body, look);
      this.ownShirt = look.shirt;
      own.set(material, body);
      copy = body;
    }
    return copy;
  }

  /** Wears a cosmetic look: the shirt colour is a shader uniform, the mask hangs on the head bone. */
  setLook(look: LookView): void {
    if (this.dressed) {
      this.dressed.wear(look);
      return;
    }
    this.clothing?.shirt.setHex(look.outfit ?? this.ownShirt);
    this.mask?.removeFromParent();
    this.mask = look.mask ? createMask(look.mask.shape, look.mask.color) : undefined;
    const head = this.bones.get(HEAD_BONE);
    if (this.mask && head) {
      this.mask.position.copy(HEAD_CENTRE);
      this.mask.quaternion.copy(HEAD_FACING);
      this.mask.scale.setScalar(HEAD_SCALE);
      head.add(this.mask);
    }
  }

  /**
   * Each body has its own bones, and three.js keeps them in a texture per skeleton that only this
   * frees. Geometry and materials' programs are shared with everybody else, so they stay.
   */
  dispose(): void {
    this.mixer.stopAllAction();
    this.object.traverse((node) => {
      if (node instanceof SkinnedMesh) node.skeleton.dispose();
    });
  }
}

/** One set of nodes for every player; the colours are read from whoever is being drawn. */
const clothed = Fn(() => {
  const base = materialColor as unknown as Node<'vec4'>;
  const region = varying(attribute<'float'>('_region', 'float')).add(0.5).floor();
  const cloth = select(
    region.lessThan(1.5),
    wornColour('shirt'),
    select(region.lessThan(2.5), wornColour('trousers'), wornColour('shoes')),
  );
  return vec4(select(region.greaterThan(0.5), cloth, base.rgb), base.a);
})();

/** The colours a painted body wears; changing one changes the picture. */
export interface Clothing {
  readonly shirt: Color;
  readonly trousers: Color;
  readonly shoes: Color;
}

/** Recolours a body by the region code of its vertices. Exported for tests. */
export function applyClothing(material: MeshStandardNodeMaterial, look: Look): Clothing {
  const clothing = {
    shirt: new Color(look.shirt),
    trousers: new Color(look.trousers),
    shoes: new Color(look.shoes),
  };
  Object.assign(material.userData, clothing);
  material.colorNode = clothed;
  return clothing;
}
