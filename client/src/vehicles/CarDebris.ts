import { Mesh, Vector3, type Scene } from 'three';
import { groundAt, type GameMap, type VehicleWire } from '@heist/shared';
import { newLook, wear } from './carMaterial';
import type { CarModel } from './CarModel';

/** How many parts lie about at most; the oldest goes first. */
const MOST = 24;
/** How long a part lies there (s), and over how long it sinks away. */
const STAYS = 45;
const SINKS = 2;
const GRAVITY = 14;
/** What is left of its speed when it bounces, and along the ground. */
const BOUNCE = 0.42;
const DRAG = 0.72;
/** Slower than this (m/s) after a bounce it stays down. */
const RESTS_BELOW = 0.9;

interface Part {
  readonly mesh: Mesh;
  readonly speed: Vector3;
  readonly spin: Vector3;
  /** How far its middle is above the ground when it lies flat (m). */
  readonly thick: number;
  /** Turned this far about z it lies flat (rad). */
  readonly flat: number;
  age: number;
  lying: boolean;
}

/**
 * Wheels and bonnets that fly off when a car blows up (Phase 57). Every computer throws its own:
 * nothing that happens in the match depends on where they land.
 */
export class CarDebris {
  private readonly parts: Part[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly map: () => GameMap,
    private readonly random: () => number = Math.random,
  ) {}

  get count(): number {
    return this.parts.length;
  }

  /** The car has just blown up. */
  burst(car: Pick<VehicleWire, 'id' | 'x' | 'y' | 'z' | 'yaw'>, model: CarModel): void {
    const look = newLook(model.look.state.x, car.id, model.look.cabin.toArray());
    look.more.w = 1;
    const { random } = this;
    const sin = Math.sin(car.yaw);
    const cos = Math.cos(car.yaw);
    for (const { geometry, at, wheel } of model.loose) {
      const mesh = new Mesh(geometry, model.material);
      mesh.castShadow = mesh.receiveShadow = true;
      wear(mesh, look);
      mesh.position.set(
        car.x + at.x * cos + at.z * sin,
        car.y + at.y,
        car.z - at.x * sin + at.z * cos,
      );
      mesh.rotation.set(0, car.yaw, 0, 'YXZ');
      const out = wheel ? Math.sign(at.x) * (3 + random() * 3) : (random() - 0.5) * 3;
      const ahead = -(1 + random() * 3);
      this.scene.add(mesh);
      this.parts.push({
        mesh,
        speed: new Vector3(
          out * cos + ahead * sin,
          (wheel ? 5 : 8) + random() * 3,
          -out * sin + ahead * cos,
        ),
        spin: new Vector3((random() - 0.5) * 12, (random() - 0.5) * 5, (random() - 0.5) * 12),
        thick: wheel ? 0.12 : 0.05,
        flat: wheel ? Math.PI / 2 : 0,
        age: 0,
        lying: false,
      });
    }
    while (this.parts.length > MOST) this.drop(0);
  }

  update(dtSeconds: number): void {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const part = this.parts[i] as Part;
      part.age += dtSeconds;
      if (part.age > STAYS + SINKS) this.drop(i);
      else if (part.age > STAYS) part.mesh.position.y -= (dtSeconds / SINKS) * 0.4;
      else if (!part.lying) this.fly(part, dtSeconds);
    }
  }

  private fly(part: Part, dt: number): void {
    const { position, rotation } = part.mesh;
    part.speed.y -= GRAVITY * dt;
    position.addScaledVector(part.speed, dt);
    rotation.x += part.spin.x * dt;
    rotation.y += part.spin.y * dt;
    rotation.z += part.spin.z * dt;
    const floor = groundAt(this.map(), position.x, position.z) + part.thick;
    if (position.y > floor || part.speed.y > 0) return;
    position.y = floor;
    part.speed.y *= -BOUNCE;
    part.speed.x *= DRAG;
    part.speed.z *= DRAG;
    part.spin.multiplyScalar(0.6);
    if (part.speed.length() > RESTS_BELOW) return;
    part.lying = true;
    rotation.x = 0;
    rotation.z = part.flat;
  }

  private drop(i: number): void {
    const [part] = this.parts.splice(i, 1);
    if (part) this.scene.remove(part.mesh);
  }
}
