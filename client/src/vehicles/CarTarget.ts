import { Matrix4, Vector3 } from 'three';
import type { Vec3 } from '@heist/shared';
import { traceMesh } from '../render/action/traceMesh';
import type { Pane, Struck, Target } from '../render/action/targets';
import { WINDOWS, windowAt, type CarModel, type CarWindow } from './CarModel';

/** No part of a car is further than this (m) from its middle. */
const LARGEST = 3.6;
/** How wide and high the windows of a car are (m), about: for the pieces that fall out. */
const SIZE: Readonly<Record<CarWindow, readonly [number, number]>> = {
  front: [1.2, 0.45],
  back: [1.1, 0.35],
  leftFront: [0.75, 0.35],
  leftBack: [0.75, 0.35],
  rightFront: [0.75, 0.35],
  rightBack: [0.75, 0.35],
};
const TINTED = 0xbcd2ca;

/** Cars as they are drawn: a bullet meets the bonnet, a door, a wheel or one of the windows. */
export class CarTarget implements Target {
  private readonly toCar = new Matrix4();
  private readonly from = new Vector3();
  private readonly way = new Vector3();
  private readonly at = new Vector3();
  private readonly normal = new Vector3();

  constructor(private readonly cars: () => Iterable<readonly [id: number, model: CarModel]>) {}

  strike(from: Vec3, way: Vec3, reach: number): Struck | undefined {
    let best: Struck | undefined;
    for (const [id, model] of this.cars()) {
      const { object } = model;
      if (!object.visible) continue;
      // How far the middle of the car is from the bullet's way.
      this.at.copy(object.position).sub(this.from.copy(from as Vector3));
      this.way.copy(way as Vector3);
      const along = Math.max(0, Math.min(reach, this.at.dot(this.way)));
      if (this.at.addScaledVector(this.way, -along).lengthSq() > LARGEST * LARGEST) continue;
      object.updateMatrixWorld();
      this.toCar.copy(object.matrixWorld).invert();
      this.from.applyMatrix4(this.toCar);
      this.way.transformDirection(this.toCar);
      const hit = traceMesh(model.shape, this.from, this.way, best?.far ?? reach);
      if (!hit) continue;
      this.at.copy(this.from).addScaledVector(this.way, hit.far);
      this.normal.set(hit.nx, hit.ny, hit.nz);
      const window = windowAt(model.look.cabin, this.at, this.normal);
      this.normal.transformDirection(object.matrixWorld);
      this.at.applyMatrix4(object.matrixWorld);
      const { x, y, z } = this.at;
      const { x: nx, y: ny, z: nz } = this.normal;
      const pane = window ? this.pane(id, model, window, { x, y, z }) : undefined;
      best = {
        far: hit.far,
        x,
        y,
        z,
        nx,
        ny,
        nz,
        stuff: pane ? 'glass' : 'metal',
        rider: object,
        ...(pane ? { pane } : {}),
      };
    }
    return best;
  }

  panesNear(at: Vec3, radius: number): Pane[] {
    const out: Pane[] = [];
    for (const [id, model] of this.cars()) {
      const { position } = model.object;
      if (model.look.cabin.x === 0) continue; // a motorbike
      if (Math.hypot(position.x - at.x, position.y - at.y, position.z - at.z) > radius) continue;
      for (const window of WINDOWS)
        if (model.glassOf(window) !== 'gone') out.push(this.pane(id, model, window));
    }
    return out;
  }

  /** `at`: where in the world it is, if not in the middle of where such a window sits. */
  private pane(id: number, model: CarModel, window: CarWindow, at?: Vec3): Pane {
    const { yaw } = { yaw: model.object.rotation.y };
    const [wide, tall] = SIZE[window];
    const { cabin } = model.look;
    const ends = window === 'front' || window === 'back';
    const side = window.startsWith('left') ? -1 : 1;
    // Out of the window, as the car sees it.
    const [nx, nz] = ends ? [0, window === 'front' ? -1 : 1] : [side, 0];
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const turned = (x: number, z: number) => [x * cos + z * sin, z * cos - x * sin] as const;
    const [ox, oz] = turned(nx, nz);
    const middle = (cabin.z + cabin.w) / 2;
    const seat = window.endsWith('Front') ? cabin.z + 0.75 : cabin.w - 0.6;
    const [px, pz] = turned(
      ends ? 0 : side * 0.75,
      ends ? middle + (nz * (cabin.w - cabin.z)) / 2 : seat,
    );
    const { position } = model.object;
    return {
      key: `car:${id}:${window}`,
      x: at?.x ?? position.x + px,
      y: at?.y ?? position.y + (cabin.x + cabin.y) / 2,
      z: at?.z ?? position.z + pz,
      ax: -oz,
      az: ox,
      nx: ox,
      nz: oz,
      wide,
      tall,
      colour: TINTED,
      // A windscreen is two sheets with a film between them: it stays in long after the others.
      holds: window === 'front' ? 5 : 1.2,
      flat: false,
      get broken() {
        return model.glassOf(window) === 'gone';
      },
      setBroken: (broken) => model.setGlass(window, broken ? 'gone' : 'whole'),
      crack: () => model.setGlass(window, 'cracked'),
    };
  }
}
