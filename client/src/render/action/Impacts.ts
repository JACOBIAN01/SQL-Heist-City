import type { Scene } from 'three';
import type { CarFootprint, GameMap, Vec3 } from '@heist/shared';
import type { StreetEffects } from '../StreetEffects';
import { Bits } from './Bits';
import { BrokenGlass } from './BrokenGlass';
import { Marks } from './Marks';
import { STUFF } from './stuff';
import { surfaceAt } from './surfaceHit';
import type { Struck, Target } from './targets';

/** Further from the camera than this (m) nobody sees a bullet hole. */
const SEEN = 90;
/**
 * What is drawn is looked for from this far before to this far past where the server stopped the
 * bullet (m): its boxes are plain, and a car's hull is as high over the bonnet as over the roof.
 */
const BEFORE = 1.6;
const PAST = 1.2;
const PAST_CAR = 5;
/** Bullets looked at this closely per frame; the rest of a hail of them make do with the boxes. */
const CLOSELY = 10;

/** A blast breaks windows this far off (m), and throws this many lumps. */
const BREAKS = 15;
const LUMPS = 46;

type Street = Pick<StreetEffects, 'dust' | 'sparks' | 'explosion' | 'floor'>;

/**
 * What bullets and blasts do where they land (62.3). All of it is made here from hits already
 * known; nothing is sent for it.
 * Pattern: Facade — Why: whoever knows a shot ended somewhere says so once; what it hit, and the
 * dust, sparks, splinters, hole or broken window that calls for, are decided in one place.
 */
export class Impacts {
  readonly marks: Marks;
  readonly chips: Bits;
  readonly glass: Bits;
  readonly panes: BrokenGlass;
  private closely = CLOSELY;

  constructor(
    scene: Scene,
    private readonly street: Street,
    private map: GameMap,
    private readonly cars: () => Iterable<CarFootprint>,
    private readonly viewer: () => Vec3,
    /** What there is to see, asked anew each time: the city arrives after play has begun. */
    private readonly targets: () => readonly Target[] = () => [],
    private readonly rng: () => number = Math.random,
  ) {
    this.marks = new Marks(scene, undefined, rng);
    this.chips = new Bits(scene, 'chips', 420, 26, rng);
    this.glass = new Bits(scene, 'glass', 1400, 40, rng);
    this.panes = new BrokenGlass(
      scene,
      this.glass,
      this.marks,
      (x, y, z) => street.floor(x, y, z),
      undefined,
      rng,
    );
  }

  setMap(map: GameMap): void {
    this.map = map;
  }

  /**
   * A bullet that came from `from` stopped at `end`; `person` when it was somebody that stopped it.
   * `force`: what is behind it, against a pistol's.
   */
  bullet(end: Vec3, person = false, from?: Vec3, force = 1): void {
    const eye = this.viewer();
    if (Math.hypot(end.x - eye.x, end.y - eye.y, end.z - eye.z) > SEEN) return;
    // People: a puff of cloth. No blood in a school game.
    if (person) {
      this.street.dust(end.x, end.y, end.z, 0xd9d4ca);
      return;
    }
    const box = surfaceAt(this.map, this.cars(), end.x, end.y, end.z);
    if (!box) return;
    const long = from ? Math.hypot(end.x - from.x, end.y - from.y, end.z - from.z) : 0;
    const way =
      from && long > 0.5
        ? { x: (end.x - from.x) / long, y: (end.y - from.y) / long, z: (end.z - from.z) / long }
        : { x: -box.nx, y: -box.ny, z: -box.nz };
    const seen = this.look(end, way, box.car ? PAST_CAR : PAST, Math.min(BEFORE, long || BEFORE));
    if (seen) this.show(seen, way, force);
    // Nothing is drawn where the box of a car is: over the bonnet, or it has driven on.
    else if (box.car) this.street.sparks(end.x, end.y, end.z, 6, 4);
    else this.show({ ...box, far: 0, x: end.x, y: end.y, z: end.z }, way, force);
  }

  private look(end: Vec3, way: Vec3, past: number, before: number): Struck | undefined {
    if (this.closely <= 0) return undefined;
    this.closely--;
    const from = {
      x: end.x - way.x * before,
      y: end.y - way.y * before,
      z: end.z - way.z * before,
    };
    let best: Struck | undefined;
    for (const target of this.targets()) {
      const hit = target.strike(from, way, best?.far ?? before + past);
      if (hit && (!best || hit.far < best.far)) best = hit;
    }
    return best;
  }

  private show(at: Struck, way: Vec3, force: number): void {
    const { x, y, z, nx, ny, nz, pane } = at;
    const { dust, sparks, chips, mark } = STUFF[at.stuff];
    const { rng, street } = this;
    if (pane?.broken) return; // straight through
    const out = { x: x + nx * 0.05, y: y + ny * 0.05, z: z + nz * 0.05 };
    if (sparks > 0) street.sparks(out.x, out.y, out.z, sparks, at.stuff === 'metal' ? 4.5 : 2.5);
    if (dust) street.dust(out.x, out.y, out.z, dust.colour, dust.much);
    // Off the wall, and a little the way the bullet would have gone had it been a mirror.
    const back = 2 * (way.x * nx + way.y * ny + way.z * nz);
    const off = {
      nx: nx * 0.8 + (way.x - back * nx) * 0.4,
      ny: ny * 0.8 + (way.y - back * ny) * 0.4 + 0.2,
      nz: nz * 0.8 + (way.z - back * nz) * 0.4,
    };
    if (chips)
      this.chips.throw({
        ...out,
        ...off,
        count: Math.round(chips.count * (0.6 + rng() * 0.8)),
        speed: 3.2,
        size: 0.03,
        colour: chips.colour,
        long: chips.long,
        floor: street.floor(x + nx * 0.4, y + 0.1, z + nz * 0.4),
      });
    if (at.stuff === 'glass') {
      this.glass.throw({
        ...out,
        ...off,
        count: 5,
        speed: 2.4,
        size: 0.03,
        colour: pane?.colour ?? 0xd6e6e0,
        floor: street.floor(x + nx * 0.4, y, z + nz * 0.4),
      });
      if (pane && this.panes.hit(pane, force)) return;
    }
    if (!mark) return;
    this.marks.add({
      x,
      y,
      z,
      nx,
      ny,
      nz,
      kind: mark.kind,
      size: this.fitting(at, mark.size * (0.8 + rng() * 0.45) * Math.sqrt(force)),
      fresh: mark.fresh,
      ...(pane ? { on: pane.key } : {}),
      ...(at.rider ? { rider: at.rider } : {}),
    });
  }

  /** Cracks end at the frame. */
  private fitting({ x, y, z, pane }: Struck, size: number): number {
    if (!pane?.flat) return size;
    const along = Math.abs((x - pane.x) * pane.ax + (z - pane.z) * pane.az);
    const room = Math.min(pane.wide / 2 - along, pane.tall / 2 - Math.abs(y - pane.y));
    return Math.max(0.05, Math.min(size, room));
  }

  /** Something blew up: fire and smoke, a burnt patch, lumps of road, and no window left whole. */
  blast(at: Vec3): void {
    const { street, rng } = this;
    street.explosion(at.x, at.y, at.z);
    const eye = this.viewer();
    if (Math.hypot(at.x - eye.x, at.z - eye.z) > SEEN * 1.6) return;
    const floor = street.floor(at.x, at.y + 0.5, at.z);
    this.marks.add({
      x: at.x,
      y: floor + 0.012,
      z: at.z,
      nx: 0,
      ny: 1,
      nz: 0,
      kind: 'scorch',
      size: 3.4 + rng(),
      fresh: 0x0a0908,
    });
    for (const [colour, count, size] of [
      [0x2c2b2a, LUMPS * 0.6, 0.09],
      [0x8f8b83, LUMPS * 0.4, 0.07],
    ] as const)
      this.chips.throw({
        x: at.x,
        y: floor + 0.4,
        z: at.z,
        nx: 0,
        ny: 1,
        nz: 0,
        count: Math.round(count),
        speed: 11,
        size,
        colour,
        long: 1.3,
        floor,
      });
    for (const target of this.targets())
      for (const pane of target.panesNear(at, BREAKS)) {
        const away = Math.hypot(pane.x - at.x, pane.y - at.y, pane.z - at.z);
        // Near it all of them; at the edge some hold.
        if (rng() < 1.35 - away / BREAKS) this.panes.shatter(pane, 1.2 + rng() * 1.6);
      }
  }

  update(dtSeconds: number): void {
    this.closely = CLOSELY;
    this.marks.update();
    this.chips.update(dtSeconds);
    this.glass.update(dtSeconds);
  }
}
