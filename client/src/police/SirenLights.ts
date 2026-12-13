import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  SphereGeometry,
  type Scene,
} from 'three';
import { VehicleFlag, type VehicleWire } from '@heist/shared';

const MOST = 24;
const RED = new Color(0xff2418);
const BLUE = new Color(0x2a5bff);
const OFF = new Color(0x000000);
/** Flashes a second of each lamp. */
const RATE = 2.4;
const ROOF = 1.5;

/** Red and blue lights on every car with its siren on, and what they throw on the road: two draw calls. */
export class SirenLights {
  private readonly lamps: InstancedMesh;
  private readonly glow: InstancedMesh;
  private readonly dummy = new Object3D();
  private time = 0;

  constructor(scene: Scene) {
    const light = (opacity: number) =>
      new MeshBasicMaterial({
        transparent: true,
        opacity,
        blending: AdditiveBlending,
        depthWrite: false,
      });
    this.lamps = new InstancedMesh(new SphereGeometry(0.24, 8, 6), light(1), MOST * 2);
    this.glow = new InstancedMesh(
      new CircleGeometry(3.6, 18).rotateX(-Math.PI / 2),
      light(0.22),
      MOST * 2,
    );
    for (const mesh of [this.lamps, this.glow]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
    }
  }

  /** How many cars are flashing. */
  get count(): number {
    return this.lamps.count / 2;
  }

  update(cars: Iterable<VehicleWire>, dtSeconds: number): void {
    this.time += dtSeconds;
    let n = 0;
    for (const car of cars) {
      if (!(car.flags & VehicleFlag.Siren) || n >= MOST * 2) continue;
      const beat = (this.time * RATE + car.id * 0.37) % 1;
      for (const side of [-1, 1]) {
        const on = side < 0 ? beat < 0.5 : beat >= 0.5;
        const colour = on ? (side < 0 ? RED : BLUE) : OFF;
        const x = car.x + Math.cos(car.yaw) * side * 0.38;
        const z = car.z - Math.sin(car.yaw) * side * 0.38;
        this.put(this.lamps, n, x, ROOF, z, colour);
        this.put(this.glow, n, x + (x - car.x) * 6, 0.06, z + (z - car.z) * 6, colour);
        n++;
      }
    }
    for (const mesh of [this.lamps, this.glow]) {
      mesh.count = n;
      mesh.visible = n > 0;
      if (n === 0) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private put(mesh: InstancedMesh, i: number, x: number, y: number, z: number, c: Color): void {
    this.dummy.position.set(x, y, z);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(i, this.dummy.matrix);
    mesh.setColorAt(i, c);
  }
}
