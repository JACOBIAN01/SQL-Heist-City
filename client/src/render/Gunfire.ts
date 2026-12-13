import type { Scene } from 'three';
import type { CarFootprint, GameMap, Vec3 } from '@heist/shared';
import { BulletMarks } from './BulletMarks';
import { Casings } from './Casings';
import type { StreetEffects } from './StreetEffects';
import { surfaceAt } from './surfaceHit';

/** Further from the camera than this (m) nobody sees a bullet hole. */
const SEEN = 90;

/**
 * What bullets do where they land, and the brass they leave behind (42.1). All of it is made here
 * from shots already known; nothing is sent for it.
 * Pattern: Facade — Why: whoever knows a shot ended somewhere says so once; what it hit, and the
 * dust, sparks, mark or cloth that calls for, are decided in one place.
 */
export class Gunfire {
  readonly marks: BulletMarks;
  readonly casings: Casings;

  constructor(
    scene: Scene,
    private readonly street: Pick<StreetEffects, 'dust' | 'sparks'>,
    private map: GameMap,
    private readonly cars: () => Iterable<CarFootprint>,
    private readonly viewer: () => Vec3,
  ) {
    this.marks = new BulletMarks(scene);
    this.casings = new Casings(scene);
  }

  setMap(map: GameMap): void {
    this.map = map;
  }

  /** A bullet stopped at `end`; `person` when it was somebody that stopped it. */
  impact(end: Vec3, person = false): void {
    const eye = this.viewer();
    if (Math.hypot(end.x - eye.x, end.y - eye.y, end.z - eye.z) > SEEN) return;
    // People: a puff of cloth. No blood in a school game.
    if (person) {
      this.street.dust(end.x, end.y, end.z, 0xd9d4ca);
      return;
    }
    const hit = surfaceAt(this.map, this.cars(), end.x, end.y, end.z);
    if (!hit) return;
    const { nx, ny, nz } = hit;
    const x = end.x + nx * 0.06;
    const y = end.y + ny * 0.06;
    const z = end.z + nz * 0.06;
    if (hit.material === 'metal') {
      this.street.sparks(x, y, z, 9, 4);
      return;
    }
    this.street.sparks(x, y, z, 3, 2.5);
    this.street.dust(x, y, z, hit.material === 'ground' ? 0x8d8a84 : 0xb3a998);
    this.marks.add(end.x, end.y, end.z, nx, ny, nz, 0.8 + ((end.x * 7 + end.z * 13) % 1) * 0.3);
  }

  /** Brass out of a gun held at `at`, over a floor at `floor`. */
  eject(at: Vec3, yaw: number, floor: number): void {
    this.casings.eject(at.x, at.y, at.z, yaw, floor);
  }

  update(dtSeconds: number): void {
    this.casings.update(dtSeconds);
  }
}
