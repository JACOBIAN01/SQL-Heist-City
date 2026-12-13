import type { AtmosphereSettings, CityLayout, Rect, Rng } from '@heist/shared';
import { SeededRng, seedOf } from '@heist/shared';

type CrowdSettings = AtmosphereSettings['crowd'];

/** A closed path around a block's sidewalk, as four corners in order. */
export interface Ring {
  readonly corners: readonly { readonly x: number; readonly z: number }[];
  readonly length: number;
}

/** The sidewalk ring of a rectangle: its outline pulled in by `inset`, walked clockwise from above. */
export function ringOf(rect: Rect, inset: number): Ring {
  const a = { x: rect.minX + inset, z: rect.minZ + inset };
  const b = { x: rect.maxX - inset, z: rect.minZ + inset };
  const c = { x: rect.maxX - inset, z: rect.maxZ - inset };
  const d = { x: rect.minX + inset, z: rect.maxZ - inset };
  const corners = [a, b, c, d];
  const length = corners.reduce((sum, p, i) => {
    const q = corners[(i + 1) % 4] as { x: number; z: number };
    return sum + Math.hypot(q.x - p.x, q.z - p.z);
  }, 0);
  return { corners, length };
}

/** Where `s` metres along a ring is, wrapped round, and which way a walker facing forward looks. */
export function pointOn(ring: Ring, s: number): { x: number; z: number; heading: number } {
  let at = ((s % ring.length) + ring.length) % ring.length;
  for (let i = 0; i < 4; i++) {
    const p = ring.corners[i] as { x: number; z: number };
    const q = ring.corners[(i + 1) % 4] as { x: number; z: number };
    const side = Math.hypot(q.x - p.x, q.z - p.z);
    if (at <= side || i === 3) {
      const t = side === 0 ? 0 : at / side;
      return {
        x: p.x + (q.x - p.x) * t,
        z: p.z + (q.z - p.z) * t,
        heading: Math.atan2(q.x - p.x, q.z - p.z),
      };
    }
    at -= side;
  }
  return { x: 0, z: 0, heading: 0 };
}

interface Walker {
  ring: number;
  s: number;
  /** +1 forward round the ring, −1 back. */
  dir: 1 | -1;
  readonly pace: number;
  readonly tint: number;
  fleeUntil: number;
  fleeDir: 1 | -1;
  /** Off the ring by this much (m): they dived, were thrown, or are on their way back. */
  ox: number;
  oz: number;
  /** Sliding over the ground (m/s) after a dive or a knock. */
  vx: number;
  vz: number;
  /** Seconds left off their feet, and how long that is in all; 0 on their feet. */
  downLeft: number;
  downFor: number;
  /** Seconds until they stop for a moment (positive) or left of standing still (negative). */
  stroll: number;
  heading: number;
  /** Where they are, kept from the last update. */
  x: number;
  z: number;
}

/** What somebody is doing, as far as drawing them goes. */
export type PedAct = 'walk' | 'idle' | 'run' | 'down';

/** One person as the renderer needs them. */
export interface PedPose {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  /** Radians, 0 facing +z (the way a body faces at yaw 0 is −z, so the renderer turns it). */
  readonly heading: number;
  readonly act: PedAct;
  /** Off their feet: seconds since it happened and seconds until they stand again. */
  readonly downSince: number;
  readonly downLeft: number;
  readonly moving: boolean;
  readonly fleeing: boolean;
  readonly tint: number;
  /** A per-person offset so a crowd does not step in time. */
  readonly phase: number;
}

/** A car as far as somebody on the sidewalk cares. */
export interface CrowdCar {
  readonly x: number;
  readonly z: number;
  /** Where it is going, m/s. */
  readonly vx: number;
  readonly vz: number;
  readonly yaw: number;
  readonly length: number;
  readonly width: number;
}

/** A car slower than this (m/s) frightens nobody. */
const CAR_FEARED = 4;
/** People look this far ahead of a car (s) and this much to its sides (m) before they jump. */
const LOOK_AHEAD = 0.75;
const CLEARANCE = 0.75;
const DIVE_SPEED = 4.6;
/** Seconds off their feet after a dive and after being hit, getting up included. */
const DIVE_SECONDS = 1.7;
const KNOCKED_SECONDS = 3.4;
/** How fast somebody sliding over the ground stops (m/s²). */
const SLIDE_STOP = 6;
/** A bullet passing this close to somebody's middle (m) throws them down. */
const BULLET_NEAR = 0.45;
const PUNCH_REACH = 1.9;
/** Gap kept to the buildings (m). */
const WALL_GAP = 0.35;
/** Somebody this far away (m) is not missed when they turn up as a car's thrown-out driver. */
const OUT_OF_SIGHT = 70;

const TINTS = [
  0xc0392b, 0x2980b9, 0x27ae60, 0xd4a017, 0x8e44ad, 0x16a085, 0xecf0f1, 0x7f8c8d, 0xe67e22,
  0x34495e,
];

/**
 * The street crowd (Phases 29.1 and 43): people strolling round the sidewalks of every block, who
 * run from gunfire, dive out of the way of cars, and are knocked off their feet by what they could
 * not avoid, then get up and run. It is scenery with a little life: a pure model with no drawing,
 * seeded from the city so everyone sees much the same crowd, and never part of the game state (the
 * server knows nothing of it). Nobody dies: they always get up.
 */
export class CrowdModel {
  private readonly rings: Ring[];
  private readonly walkers: Walker[] = [];
  private time = 0;
  private readonly sidewalk: number;
  /** Somebody cried out at (x, z): for the sound of it. */
  onShout: ((x: number, z: number) => void) | undefined;

  constructor(
    city: CityLayout,
    private readonly settings: () => CrowdSettings,
    seed = 'crowd',
  ) {
    const inset = city.settings.sidewalkWidth / 2;
    this.sidewalk = inset;
    this.rings = city.blocks.map((b) => ringOf(b.outer, inset));
    this.populate(new SeededRng(seedOf('crowd', seed)), settings().count);
  }

  get size(): number {
    return this.walkers.length;
  }

  /** People are spread over the blocks in proportion to the length of their sidewalks. */
  private populate(rng: Rng, count: number): void {
    const total = this.rings.reduce((sum, r) => sum + r.length, 0);
    if (total === 0) return;
    for (let n = 0; n < count; n++) {
      let pick = rng.next() * total;
      let ring = 0;
      for (let i = 0; i < this.rings.length; i++) {
        pick -= (this.rings[i] as Ring).length;
        if (pick <= 0) {
          ring = i;
          break;
        }
      }
      this.walkers.push({
        ring,
        s: rng.next() * (this.rings[ring] as Ring).length,
        dir: rng.bool(0.5) ? 1 : -1,
        pace: 0.8 + rng.next() * 0.45,
        tint: TINTS[rng.int(0, TINTS.length - 1)] as number,
        fleeUntil: 0,
        fleeDir: 1,
        ox: 0,
        oz: 0,
        vx: 0,
        vz: 0,
        downLeft: 0,
        downFor: 0,
        stroll: 4 + rng.next() * 40,
        heading: 0,
        x: 0,
        z: 0,
      });
    }
    for (const w of this.walkers) this.settle(w);
  }

  /** Where somebody on their feet is and looks. */
  private settle(w: Walker): void {
    const p = pointOn(this.rings[w.ring] as Ring, w.s);
    w.x = p.x + w.ox;
    w.z = p.z + w.oz;
    // Walking backwards round the ring means facing the other way.
    w.heading = w.dir === 1 ? p.heading : p.heading + Math.PI;
  }

  /** Advances everyone by `dt` seconds; `cars` are the moving ones. */
  update(dt: number, cars: Iterable<CrowdCar> = []): void {
    this.time += dt;
    const { walkSpeed, fleeSpeed } = this.settings();
    for (const w of this.walkers) {
      if (w.downLeft > 0) {
        this.slide(w, dt);
        continue;
      }
      const fleeing = this.time < w.fleeUntil;
      if (fleeing) w.dir = w.fleeDir;
      w.stroll -= dt;
      const back = Math.hypot(w.ox, w.oz);
      if (back > 0) {
        // Back to the way they were going first.
        const step = Math.min(back, (fleeing ? fleeSpeed : walkSpeed) * dt);
        const hx = -w.ox / back;
        const hz = -w.oz / back;
        w.ox += hx * step;
        w.oz += hz * step;
        this.settle(w);
        w.heading = Math.atan2(hx, hz);
        continue;
      }
      // Now and then somebody stops for a moment.
      if (w.stroll < -4) w.stroll = 12 + ((w.s * 7.3) % 25);
      if (!fleeing && w.stroll < 0) continue;
      w.s += w.dir * (fleeing ? fleeSpeed : walkSpeed * w.pace) * dt;
      this.settle(w);
    }
    for (const car of cars) this.mind(car);
  }

  /** Off their feet: sliding to a stop, kept out of the buildings, then up again. */
  private slide(w: Walker, dt: number): void {
    w.downLeft -= dt;
    const speed = Math.hypot(w.vx, w.vz);
    if (speed > 0) {
      const keep = Math.max(0, speed - SLIDE_STOP * dt) / speed;
      w.ox += w.vx * dt;
      w.oz += w.vz * dt;
      w.vx *= keep;
      w.vz *= keep;
      const p = pointOn(this.rings[w.ring] as Ring, w.s);
      const at = this.outOfBuildings(w.ring, p.x + w.ox, p.z + w.oz);
      w.ox = at.x - p.x;
      w.oz = at.z - p.z;
      w.x = at.x;
      w.z = at.z;
    }
    if (w.downLeft <= 0) w.downLeft = 0;
  }

  /** The lots start half a sidewalk inside the ring. */
  private outOfBuildings(ring: number, x: number, z: number): { x: number; z: number } {
    const [a, , c] = (this.rings[ring] as Ring).corners as [
      { x: number; z: number },
      { x: number; z: number },
      { x: number; z: number },
    ];
    const inset = this.sidewalk - WALL_GAP;
    const gaps = [x - a.x - inset, c.x - inset - x, z - a.z - inset, c.z - inset - z];
    const least = Math.min(...gaps);
    if (least <= 0) return { x, z };
    const side = gaps.indexOf(least);
    return {
      x: side === 0 ? x - least : side === 1 ? x + least : x,
      z: side === 2 ? z - least : side === 3 ? z + least : z,
    };
  }

  /** Jumps out of a car's way, or is thrown by it. */
  private mind(car: CrowdCar): void {
    const speed = Math.hypot(car.vx, car.vz);
    if (speed < CAR_FEARED) return;
    const dx = car.vx / speed;
    const dz = car.vz / speed;
    const ahead = car.length / 2 + speed * LOOK_AHEAD;
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    for (const w of this.walkers) {
      if (w.downLeft > 0) continue;
      const rx = w.x - car.x;
      const rz = w.z - car.z;
      const along = rx * dx + rz * dz;
      if (along < -car.length || along > ahead) continue;
      const across = rx * -dz + rz * dx;
      if (Math.abs(across) > car.length / 2 + CLEARANCE) continue;
      const touching =
        Math.abs(rx * fx + rz * fz) < car.length / 2 + 0.25 &&
        Math.abs(rx * -fz + rz * fx) < car.width / 2 + 0.25;
      if (touching) {
        this.knock(w, car.vx * 0.75, car.vz * 0.75, KNOCKED_SECONDS);
        continue;
      }
      if (along < 0 || Math.abs(across) > car.width / 2 + CLEARANCE) continue;
      const side = across >= 0 ? 1 : -1;
      this.knock(w, -dz * side * DIVE_SPEED, dx * side * DIVE_SPEED, DIVE_SECONDS);
    }
  }

  /** Off their feet, thrown this way; they get up later and run. */
  private knock(w: Walker, vx: number, vz: number, seconds: number): void {
    w.vx = vx;
    w.vz = vz;
    w.downFor = seconds;
    w.downLeft = seconds;
    // The fall goes backwards: they face what hit them.
    w.heading = Math.atan2(-vx, -vz);
    this.flee(w, w.x + w.vx * -2, w.z + w.vz * -2, seconds);
    this.onShout?.(w.x, w.z);
  }

  /** Runs, whichever way round the block takes them further from (x, z). */
  private flee(w: Walker, x: number, z: number, after = 0): void {
    w.fleeUntil = this.time + after + this.settings().fleeSeconds;
    const ring = this.rings[w.ring] as Ring;
    const ahead = pointOn(ring, w.s + 2);
    const behind = pointOn(ring, w.s - 2);
    w.fleeDir =
      Math.hypot(ahead.x - x, ahead.z - z) >= Math.hypot(behind.x - x, behind.z - z) ? 1 : -1;
  }

  /** A shot went off at (x, z): everyone who can hear it runs, away from it, for a while. */
  alarm(x: number, z: number): void {
    const { hearRadius } = this.settings();
    let cried = false;
    for (const w of this.walkers) {
      const d = Math.hypot(w.x - x, w.z - z);
      if (d > hearRadius) continue;
      // The first to start running near it cries out; a whole street at once would be noise.
      if (!cried && d < hearRadius / 2 && this.time >= w.fleeUntil) {
        cried = true;
        this.onShout?.(w.x, w.z);
      }
      this.flee(w, x, z);
    }
  }

  /** A bullet flew from one place to another: whoever it would have found throws themselves down. */
  bullet(
    from: { readonly x: number; readonly y: number; readonly z: number },
    to: { readonly x: number; readonly y: number; readonly z: number },
  ): void {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dz);
    if (length < 0.5) return;
    for (const w of this.walkers) {
      if (w.downLeft > 0) continue;
      const t = ((w.x - from.x) * dx + (w.z - from.z) * dz) / (length * length);
      if (t <= 0 || t > 1) continue;
      if (from.y + (to.y - from.y) * t > 1.9) continue;
      if (Math.hypot(from.x + dx * t - w.x, from.z + dz * t - w.z) > BULLET_NEAR) continue;
      this.knock(w, (dx / length) * 2, (dz / length) * 2, KNOCKED_SECONDS);
    }
  }

  /** Somebody at (x, z) facing `yaw` (0 is −z) threw a punch. True when it put a passer-by down. */
  punch(x: number, z: number, yaw: number): boolean {
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    for (const w of this.walkers) {
      const dx = w.x - x;
      const dz = w.z - z;
      const d = Math.hypot(dx, dz);
      if (w.downLeft > 0 || d > PUNCH_REACH || dx * fx + dz * fz < d * 0.7) continue;
      this.knock(w, fx * 3, fz * 3, KNOCKED_SECONDS);
      return true;
    }
    return false;
  }

  /**
   * The driver of a car that was just taken lands on the road at (x, z). Somebody from far away
   * plays the part, so there are never more people than were asked for.
   */
  throwOut(x: number, z: number, vx: number, vz: number): void {
    const w = this.walkers.find((p) => Math.hypot(p.x - x, p.z - z) > OUT_OF_SIGHT);
    if (!w) return;
    let nearest = Infinity;
    this.rings.forEach((ring, i) => {
      for (let s = 0; s < ring.length; s += 4) {
        const p = pointOn(ring, s);
        const d = Math.hypot(p.x - x, p.z - z);
        if (d >= nearest) continue;
        nearest = d;
        w.ring = i;
        w.s = s;
      }
    });
    const p = pointOn(this.rings[w.ring] as Ring, w.s);
    w.ox = x - p.x;
    w.oz = z - p.z;
    w.x = x;
    w.z = z;
    this.knock(w, vx, vz, DIVE_SECONDS + 0.4);
  }

  /** The people within `radius` metres of the viewer. */
  *near(viewer: { x: number; z: number }, radius: number): IterableIterator<PedPose> {
    for (let id = 0; id < this.walkers.length; id++) {
      const w = this.walkers[id] as Walker;
      if (Math.abs(w.x - viewer.x) > radius || Math.abs(w.z - viewer.z) > radius) continue;
      if (Math.hypot(w.x - viewer.x, w.z - viewer.z) > radius) continue;
      const fleeing = this.time < w.fleeUntil;
      const idle = !fleeing && w.stroll < 0 && w.ox === 0 && w.oz === 0;
      const act: PedAct = w.downLeft > 0 ? 'down' : fleeing ? 'run' : idle ? 'idle' : 'walk';
      yield {
        id,
        x: w.x,
        z: w.z,
        heading: w.heading,
        act,
        downSince: w.downFor - w.downLeft,
        downLeft: w.downLeft,
        moving: act === 'walk' || act === 'run',
        fleeing,
        tint: w.tint,
        phase: (id * 0.37) % (Math.PI * 2),
      };
    }
  }
}
