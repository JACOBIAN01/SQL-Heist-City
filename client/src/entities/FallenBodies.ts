import { Vector3, type Scene } from 'three';
import type { LookView, Uniform } from '@heist/shared';
import type { CharacterFactory, CharacterRig } from './CharacterRig';
import type { Blow } from './ragdoll/Blows';
import type { RagdollWorld } from './ragdoll/Ragdoll';

/** How long a body stays where it fell (s), and how many lie about at once. */
const STAY_SECONDS = 20;
const MAX_BODIES = 8;
/** The last of that time is spent sinking out of sight (s, m). */
const SINK_SECONDS = 1.5;
const SINK_DEPTH = 0.5;

/** Frames of standing before the fall, so that nobody drops out of the pose of the model file. */
const SETTLE = [0, 0.1] as const;

const LYING = { speed: 0, crouching: false, onGround: true };

interface Body {
  readonly rig: CharacterRig;
  readonly floor: number;
  age: number;
}

/**
 * People who were put down: each falls where they stood and stays for a while, even after the
 * player is back on their feet elsewhere. Picture only; the server knows nothing of them.
 * Pattern: Object Pool (a fixed number, the oldest goes first) — Why: a long firefight must not
 * pile up skinned meshes.
 */
export class FallenBodies {
  private readonly bodies: Body[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly createRig: CharacterFactory,
    /** What there is to fall on, one of its own for each body; without it they fall as recorded. */
    private readonly world?: () => RagdollWorld,
  ) {}

  get count(): number {
    return this.bodies.length;
  }

  /** Somebody went down here. `id`, `look` and `uniform` dress the body like the player. */
  add(
    id: number,
    at: { readonly x: number; readonly y: number; readonly z: number },
    yaw: number,
    look?: LookView,
    uniform?: Uniform,
    /** How it ended: the speed they had, and what hit them. */
    end: { readonly velocity?: Vector3; readonly blow?: Blow | undefined } = {},
  ): void {
    if (this.bodies.length >= MAX_BODIES) this.drop(0);
    const rig = this.createRig(id, { uniform, person: look?.person });
    if (look) rig.setLook?.(look);
    rig.object.position.set(at.x, at.y, at.z);
    rig.object.rotation.y = yaw;
    this.scene.add(rig.object);
    const velocity = end.velocity ?? new Vector3();
    const speed = Math.hypot(velocity.x, velocity.z);
    for (const dt of SETTLE) rig.update({ ...LYING, speed }, dt);
    if (!this.world || !rig.letGo?.(this.world(), velocity, end.blow)) rig.collapse?.();
    this.bodies.push({ rig, floor: at.y, age: 0 });
  }

  update(dtSeconds: number): void {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const body = this.bodies[i] as Body;
      body.age += dtSeconds;
      if (body.age >= STAY_SECONDS) {
        this.drop(i);
        continue;
      }
      const sinking = Math.max(0, body.age - (STAY_SECONDS - SINK_SECONDS)) / SINK_SECONDS;
      body.rig.object.position.y = body.floor - sinking * SINK_DEPTH;
      body.rig.update(LYING, dtSeconds);
    }
  }

  private drop(index: number): void {
    const [body] = this.bodies.splice(index, 1);
    body?.rig.object.removeFromParent();
    body?.rig.dispose?.();
  }
}
