import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  type Scene,
} from 'three';
import { VehicleFlag, type VehicleWire } from '@heist/shared';
import { ALL_ROUND, type LightGrid, type StreetLight } from '../render/LightGrid';

const MOST = 24;
const RED = new Color(0xff2418);
const BLUE = new Color(0x2a5bff);
/** Flashes a second of each lamp. */
const RATE = 2.4;
/** The lamps: how high above the road, and how far either side of the middle (m). */
const ROOF = 1.5;
const APART = 0.4;

/**
 * What the red and blue lamps of every car with its siren on throw on the street. The lamps
 * themselves are part of the car (see carMaterial), and light up as {@link leftLit} says.
 */
export class SirenLights {
  private readonly glow: InstancedMesh;
  private readonly dummy = new Object3D();
  private readonly colour = new Color();
  private readonly light: StreetLight = {
    ...ALL_ROUND,
    x: 0,
    y: 0,
    z: 0,
    reach: 26,
    r: 0,
    g: 0,
    b: 0,
    mains: false,
  };
  /** Painted light on the road is for computers that cannot do better. */
  private painted = true;
  private time = 0;

  constructor(scene: Scene) {
    this.glow = new InstancedMesh(
      new CircleGeometry(3.6, 18).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        transparent: true,
        opacity: 0.22,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      MOST,
    );
    this.glow.instanceMatrix.setUsage(DynamicDrawUsage);
    this.glow.frustumCulled = false;
    this.glow.count = 0;
    scene.add(this.glow);
  }

  /** How many cars are flashing. */
  get count(): number {
    return this.glow.count;
  }

  /** Whether the red lamp, on the left, of a flashing car is the one that is lit now. */
  leftLit(id: number): boolean {
    return (this.time * RATE + id * 0.37) % 1 < 0.5;
  }

  update(cars: Iterable<VehicleWire>, dtSeconds: number): void {
    this.time += dtSeconds;
    let n = 0;
    for (const car of cars) {
      if (!(car.flags & VehicleFlag.Siren) || n >= MOST) continue;
      const left = this.leftLit(car.id);
      const out = (left ? -1 : 1) * APART;
      this.dummy.position.set(
        car.x + Math.cos(car.yaw) * out * 7,
        car.y + 0.06,
        car.z - Math.sin(car.yaw) * out * 7,
      );
      this.dummy.updateMatrix();
      this.glow.setMatrixAt(n, this.dummy.matrix);
      this.glow.setColorAt(n, left ? RED : BLUE);
      n++;
    }
    this.glow.count = n;
    this.glow.visible = n > 0 && this.painted;
    if (n === 0) return;
    this.glow.instanceMatrix.needsUpdate = true;
    if (this.glow.instanceColor) this.glow.instanceColor.needsUpdate = true;
  }

  /** The red and blue it throws on the walls and the road around. */
  shine(into: LightGrid, dark: number): void {
    this.painted = false;
    const { light, colour } = this;
    // By day you see the lamps flash, hardly their light.
    const strength = 20 + 210 * dark;
    for (let i = 0; i < this.glow.count; i++) {
      this.glow.getColorAt(i, colour);
      this.glow.getMatrixAt(i, this.dummy.matrix);
      const at = this.dummy.matrix.elements;
      light.x = at[12] ?? 0;
      light.y = (at[13] ?? 0) + ROOF + 0.4;
      light.z = at[14] ?? 0;
      light.r = colour.r * strength;
      light.g = colour.g * strength;
      light.b = colour.b * strength;
      into.add(light);
    }
  }
}
