import type { AtmosphereSettings, CityLayout, Rect, Rng } from '@heist/shared';
import { SeededRng, seedOf } from '@heist/shared';

import { paceOf, type Move } from './moves';
import { crossingsIn, type Crossing, type CrowdPlaces, type Place } from './places';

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

/** How far along a ring its corner `k` is (m). */
const cornerAt = ({ corners }: Ring, k: number): number => {
  let s = 0;
  for (let i = 0; i < k; i++) {
    const [p, q] = [corners[i], corners[i + 1]] as { x: number; z: number }[];
    if (p && q) s += Math.hypot(q.x - p.x, q.z - p.z);
  }
  return s;
};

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

/** Somewhere to be for as long as nothing frightens them away, and what they do there. */
interface Post {
  readonly at: Place;
  /** One after the other, `each` seconds long. */
  readonly moves: readonly Move[];
  readonly each: number;
  readonly from: number;
}

/** On the way over a street, or waiting for the light to do it. */
interface Road {
  readonly crossing: Crossing;
  readonly from: { readonly x: number; readonly z: number };
  readonly to: { readonly x: number; readonly z: number };
  readonly ring: number;
  readonly length: number;
  along: number;
  waiting: boolean;
}

interface Walker {
  readonly id: number;
  ring: number;
  s: number;
  post: Post | undefined;
  road: Road | undefined;
  /** How this one walks. */
  readonly gait: Move;
  /** Corners passed and stops made: what they do next goes by these, so that everyone sees the same. */
  corners: number;
  stops: number;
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
  /** The height of the ground they are on (m). */
  readonly y: number;
  readonly act: PedAct;
  /** Which recording shows it, and how fast they go (m/s). */
  readonly move: Move;
  readonly speed: number;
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

const KERB = 0.15;
/** The ground inside a block, where no house stands. */
const SQUARE = -0.02;
/** How far (m) from the kerb people walk: everyone keeps to a line, and those who meet pass each other. */
const LANES = [1.3, 1.7, 2.1, 2.45] as const;
const GAITS: readonly Move[] = ['walk', 'walk2', 'stroll', 'walk', 'hurry', 'walk2', 'walk'];
/** What people do who stop for a moment on their way. */
const STOPS: readonly Move[] = [
  'text',
  'look',
  'rest',
  'call',
  'photo',
  'fidget',
  'drink',
  'stretch',
];
/** The two sides of a conversation, a turn each. */
const TALKING: readonly Move[] = ['talk', 'listen', 'tell', 'laugh', 'listen'];
const LISTENING: readonly Move[] = ['listen', 'chat', 'laugh', 'listen', 'tell'];
const WAITING: readonly (readonly Move[])[] = [
  ['wait', 'look'],
  ['text'],
  ['fidget', 'look', 'wait'],
  ['call', 'wait'],
];
const SITTING: readonly Move[] = ['seated', 'seatedLook', 'seated', 'seated'];
/** Shares of the seats and of the places at bus stops that are taken, and of all people who stand and talk. */
const TAKEN = { seats: 0.4, stops: 0.55, talking: 0.14, most: 0.5 } as const;
/** Between two who talk (m). */
const APART = 0.95;
/** Of those who come to a corner, this many in a hundred cross. */
const CROSS = 55;
/** Nobody starts over with less time than they need, and this much to spare (s). */
const SPARE = 0.6;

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
  /** {@link LANES} for each block. */
  private readonly rings: Ring[];
  private readonly crossings: ReturnType<typeof crossingsIn>;
  private readonly walkers: Walker[] = [];
  private time = 0;
  private readonly sidewalk: number;
  /** Somebody cried out at (x, z): for the sound of it. */
  onShout: ((x: number, z: number) => void) | undefined;

  constructor(
    city: CityLayout,
    private readonly settings: () => CrowdSettings,
    seed = 'crowd',
    places: CrowdPlaces = { seats: [], stops: [] },
  ) {
    this.sidewalk = city.settings.sidewalkWidth;
    this.rings = city.blocks.flatMap((b) => LANES.map((inset) => ringOf(b.outer, inset)));
    this.crossings = crossingsIn(city);
    this.populate(new SeededRng(seedOf('crowd', seed)), settings().count, places);
  }

  get size(): number {
    return this.walkers.length;
  }

  /**
   * Some have something to do somewhere; the rest are spread over the blocks in proportion to the
   * length of their sidewalks.
   */
  private populate(rng: Rng, count: number, { seats, stops }: CrowdPlaces): void {
    const total = this.rings.reduce((sum, r) => sum + r.length, 0);
    if (total === 0) return;
    const some = (places: readonly Place[], share: number) =>
      places.filter(() => rng.bool(share)).map((at) => ({ at, from: rng.next() * 60 }));
    const posts: Post[] = [
      ...some(seats, TAKEN.seats).map((p) => ({ ...p, moves: SITTING, each: 13 })),
      ...some(stops, TAKEN.stops).map((p) => ({ ...p, moves: rng.pick(WAITING), each: 11 })),
    ];
    // Too many for a small crowd: a few of every kind stay.
    const most = Math.floor(count * (TAKEN.most - TAKEN.talking));
    while (posts.length > most) posts.splice(rng.int(0, posts.length - 1), 1);
    const somewhere = () => {
      let pick = rng.next() * total;
      const ring = this.rings.findIndex((r) => (pick -= r.length) <= 0);
      const at = Math.max(0, ring);
      return { ring: at, s: rng.next() * (this.rings[at] as Ring).length };
    };
    for (let n = 0; n < Math.floor((count * TAKEN.talking) / 2); n++) {
      const { ring, s } = somewhere();
      const p = pointOn(this.rings[ring] as Ring, s);
      const way = rng.next() * Math.PI * 2;
      const [dx, dz] = [(Math.sin(way) * APART) / 2, (Math.cos(way) * APART) / 2];
      const each = 7 + rng.next() * 5;
      const from = rng.next() * 60;
      posts.push(
        { at: { x: p.x - dx, y: KERB, z: p.z - dz, heading: way }, moves: TALKING, each, from },
        {
          at: { x: p.x + dx, y: KERB, z: p.z + dz, heading: way + Math.PI },
          moves: LISTENING,
          each,
          from,
        },
      );
    }
    for (let id = 0; id < count; id++) {
      const post = posts[id];
      const { ring, s } = post ? this.nearest(post.at.x, post.at.z) : somewhere();
      const gait = rng.pick(GAITS);
      this.walkers.push({
        id,
        ring,
        s,
        post,
        road: undefined,
        gait,
        corners: 0,
        stops: 0,
        dir: rng.bool(0.5) ? 1 : -1,
        // As fast as their walk was recorded, give or take: feet that slide are the first thing one sees.
        pace: (paceOf(gait) / paceOf('walk')) * (0.92 + rng.next() * 0.16),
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
        heading: post?.at.heading ?? 0,
        x: post?.at.x ?? 0,
        z: post?.at.z ?? 0,
      });
    }
    for (const w of this.walkers) if (!w.post) this.settle(w);
  }

  /** The place on a sidewalk nearest a point. */
  private nearest(x: number, z: number): { ring: number; s: number } {
    let least = Infinity;
    const out = { ring: 0, s: 0 };
    this.rings.forEach((ring, i) => {
      const [a, , c] = ring.corners as { x: number; z: number }[];
      if (!a || !c || Math.max(a.x - x, x - c.x, a.z - z, z - c.z) > least) return;
      for (let s = 0; s < ring.length; s += 2) {
        const p = pointOn(ring, s);
        const d = Math.hypot(p.x - x, p.z - z);
        if (d >= least) continue;
        least = d;
        out.ring = i;
        out.s = s;
      }
    });
    return out;
  }

  /** Up and away from what they were at: from here on they make their way back to a sidewalk. */
  private leave(w: Walker): void {
    if (!w.post && !w.road) return;
    if (w.road && w.road.along > w.road.length / 2) {
      w.ring = w.road.ring;
      w.s = cornerAt(this.rings[w.ring] as Ring, w.road.crossing.corner);
    }
    w.post = w.road = undefined;
    const p = pointOn(this.rings[w.ring] as Ring, w.s);
    w.ox = w.x - p.x;
    w.oz = w.z - p.z;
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
  update(dt: number, cars: Iterable<CrowdCar> = [], matchSeconds = this.time): void {
    this.time += dt;
    const { walkSpeed, fleeSpeed } = this.settings();
    for (const w of this.walkers) {
      if (w.downLeft > 0) {
        this.slide(w, dt);
        continue;
      }
      const fleeing = this.time < w.fleeUntil;
      if (w.post) continue;
      if (w.road) {
        this.cross(w, w.road, dt, matchSeconds, fleeing);
        continue;
      }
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
      if (w.stroll < -(5 + ((w.id * 3) % 9))) {
        w.stroll = 14 + ((w.s * 7.3) % 30);
        w.stops++;
      }
      if (!fleeing && w.stroll < 0) continue;
      const before = w.s;
      w.s += w.dir * (fleeing ? fleeSpeed : walkSpeed * w.pace) * dt;
      if (!fleeing) this.turnCorner(w, before);
      this.settle(w);
    }
    for (const car of cars) this.mind(car);
  }

  /** At a corner some go on round the block and some over the street. */
  private turnCorner(w: Walker, before: number): void {
    const ring = this.rings[w.ring] as Ring;
    const corner = passed(ring, before, w.s);
    if (corner === undefined) return;
    w.corners++;
    const chance = w.id * 31 + w.corners * 17;
    if (chance % 100 >= CROSS) return;
    const block = Math.floor(w.ring / LANES.length);
    const ways = this.crossings[block]?.[corner] ?? [];
    const crossing = ways[chance % Math.max(1, ways.length)];
    if (!crossing) return;
    const to = crossing.block * LANES.length + (w.ring % LANES.length);
    const from = ring.corners[corner] as { x: number; z: number };
    const there = (this.rings[to] as Ring).corners[crossing.corner] as { x: number; z: number };
    w.s = cornerAt(ring, corner);
    w.road = {
      crossing,
      from,
      to: there,
      ring: to,
      length: Math.hypot(there.x - from.x, there.z - from.z),
      along: 0,
      waiting: true,
    };
  }

  /** Waits for the light, then over; whoever is frightened half-way runs the rest. */
  private cross(w: Walker, road: Road, dt: number, matchSeconds: number, fleeing: boolean): void {
    const { walkSpeed, fleeSpeed } = this.settings();
    const speed = fleeing ? fleeSpeed : walkSpeed * w.pace;
    const { from, to, length } = road;
    w.heading = Math.atan2(to.x - from.x, to.z - from.z);
    if (road.waiting) {
      if (fleeing) {
        this.leave(w);
        return;
      }
      road.waiting = road.crossing.greenLeft(matchSeconds) < length / speed + SPARE;
      if (road.waiting) return;
    }
    road.along += speed * dt;
    const t = Math.min(1, road.along / length);
    w.x = from.x + (to.x - from.x) * t;
    w.z = from.z + (to.z - from.z) * t;
    if (t < 1) return;
    w.road = undefined;
    w.ring = road.ring;
    w.dir = (w.id + w.corners) % 2 === 0 ? 1 : -1;
    // A step past the corner, or it would be passed once more.
    w.s = cornerAt(this.rings[w.ring] as Ring, road.crossing.corner) + w.dir * 0.05;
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

  /** The lots start where the sidewalk ends. */
  private outOfBuildings(ring: number, x: number, z: number): { x: number; z: number } {
    const [a, , c] = (this.rings[ring] as Ring).corners as [
      { x: number; z: number },
      { x: number; z: number },
      { x: number; z: number },
    ];
    const inset = this.sidewalk - (LANES[ring % LANES.length] ?? 0) - WALL_GAP;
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
    this.leave(w);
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
    if (w.post) this.leave(w);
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
    w.post = w.road = undefined;
    Object.assign(w, this.nearest(x, z));
    const p = pointOn(this.rings[w.ring] as Ring, w.s);
    w.ox = x - p.x;
    w.oz = z - p.z;
    w.x = x;
    w.z = z;
    this.knock(w, vx, vz, DIVE_SECONDS + 0.4);
  }

  /** How many people are within `radius` metres. */
  count(at: { x: number; z: number }, radius: number): number {
    let n = 0;
    for (const w of this.walkers) if (Math.hypot(w.x - at.x, w.z - at.z) < radius) n++;
    return n;
  }

  /** The people within `radius` metres of the viewer. */
  *near(viewer: { x: number; z: number }, radius: number): IterableIterator<PedPose> {
    for (let id = 0; id < this.walkers.length; id++) {
      const w = this.walkers[id] as Walker;
      if (Math.abs(w.x - viewer.x) > radius || Math.abs(w.z - viewer.z) > radius) continue;
      if (Math.hypot(w.x - viewer.x, w.z - viewer.z) > radius) continue;
      const fleeing = this.time < w.fleeUntil;
      const idle =
        !fleeing &&
        (w.post !== undefined ||
          (w.road ? w.road.waiting : w.stroll < 0 && w.ox === 0 && w.oz === 0));
      const act: PedAct = w.downLeft > 0 ? 'down' : fleeing ? 'run' : idle ? 'idle' : 'walk';
      const { walkSpeed, fleeSpeed } = this.settings();
      // Whoever stops for a moment turns to the street or to the shops.
      const aside = act === 'idle' && !w.post && !w.road ? (w.stops % 2 === 0 ? 1.4 : -1.4) : 0;
      yield {
        id,
        x: w.x,
        y: this.groundAt(w),
        z: w.z,
        heading: w.heading + aside,
        act,
        move: this.moveOf(w, act),
        speed: act === 'run' ? fleeSpeed : act === 'walk' ? walkSpeed * w.pace : 0,
        downSince: w.downFor - w.downLeft,
        downLeft: w.downLeft,
        moving: act === 'walk' || act === 'run',
        fleeing,
        tint: w.tint,
        phase: (id * 0.37) % (Math.PI * 2),
      };
    }
  }

  private moveOf(w: Walker, act: PedAct): Move {
    if (act === 'walk') return w.gait;
    if (act !== 'idle') return act;
    if (w.road) return w.id % 3 === 0 ? 'look' : 'wait';
    const { post } = w;
    if (!post) return STOPS[(w.id * 5 + w.stops) % STOPS.length] as Move;
    const turn = Math.floor((this.time + post.from) / post.each) % post.moves.length;
    return post.moves[turn] as Move;
  }

  /** Up on the sidewalk, down on the road, and on the ground of an open square. */
  private groundAt(w: Walker): number {
    if (w.post) return w.post.at.y;
    const { corners } = this.rings[w.ring] as Ring;
    const [a, , c] = corners as { x: number; z: number }[];
    if (!a || !c) return KERB;
    const out = Math.max(a.x - w.x, w.x - c.x, a.z - w.z, w.z - c.z);
    // On a ring this is 0; the kerb and the end of the sidewalk are this far from it.
    const kerb = LANES[w.ring % LANES.length] ?? 0;
    if (w.road && w.road.along > w.road.length / 2)
      return KERB * step(w.road.length - w.road.along - kerb);
    if (out > 0) return KERB * step(kerb - out);
    return -out > this.sidewalk - kerb ? SQUARE : KERB;
  }
}

/** 0 on the road, 1 on the kerb, in one stride. `m`: metres in from its edge. */
const step = (m: number): number => {
  const t = Math.max(0, Math.min(1, m / 0.35 + 0.5));
  return t * t * (3 - 2 * t);
};

/** The corner between two places on a ring that somebody just went past, if there was one. */
function passed(ring: Ring, before: number, after: number): number | undefined {
  const wrap = (s: number) => ((s % ring.length) + ring.length) % ring.length;
  const [from, to] = [wrap(Math.min(before, after)), wrap(Math.max(before, after))];
  for (let k = 0; k < 4; k++) {
    const at = cornerAt(ring, k);
    if (from <= to ? from < at && at <= to : at > from || at <= to) return k;
  }
  return undefined;
}
