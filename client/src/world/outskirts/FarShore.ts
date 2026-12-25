import { BoxGeometry, Color, BufferAttribute, Mesh, type BufferGeometry } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  float,
  floor,
  fract,
  hash,
  mix,
  step,
  time,
  uniform,
  uv,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SeededRng, type OutskirtsLayout, type Rng } from '@heist/shared';

/** From our beach to the other shore (m). */
export const ACROSS = 620;
/** A window of the far houses, with the wall round it (m). */
const CELL = { wide: 3.4, high: 3.8 } as const;
const HOUSES = 130;
/** The middle of the far city, and how wide it spreads (m). */
const CITY = { x: 190, spread: 330, deep: 170 } as const;
const BRIDGE = { x: -330, wide: 14, deck: 22, tower: 92, every: 17 } as const;

/** What a corner is: a wall with windows, plain stuff, or a lamp that is lit at night. */
const enum Kind {
  Plain = 0,
  Windows = 1,
  Lamp = 2,
  Beacon = 3,
}

interface Box {
  readonly at: readonly [x: number, y: number, z: number];
  readonly size: readonly [wide: number, high: number, deep: number];
  readonly colour: number;
  readonly kind?: Kind;
  readonly own?: number;
  /** Slope along z (rad). */
  readonly tilt?: number;
}

/** A box standing at `at`. Its picture coordinates count windows. */
function box({ at, size, colour, kind = Kind.Plain, own = 0, tilt = 0 }: Box): BufferGeometry {
  const g = new BoxGeometry(...size);
  const where = g.getAttribute('uv');
  const facing = g.getAttribute('normal');
  const what = new Float32Array(where.count * 2);
  const tint = new Float32Array(where.count * 3);
  const c = new Color(colour);
  for (let i = 0; i < where.count; i++) {
    const long = Math.abs(facing.getX(i)) > 0.5 ? size[2] : size[0];
    where.setXY(
      i,
      where.getX(i) * Math.max(1, Math.round(long / CELL.wide)),
      where.getY(i) * Math.max(1, Math.round(size[1] / CELL.high)),
    );
    const windows = kind === Kind.Windows && Math.abs(facing.getY(i)) < 0.5;
    what.set([windows || kind !== Kind.Windows ? kind : Kind.Plain, own], i * 2);
    c.toArray(tint, i * 3);
  }
  g.setAttribute('aWhat', new BufferAttribute(what, 2));
  g.setAttribute('color', new BufferAttribute(tint, 3));
  if (tilt) g.rotateX(tilt);
  return g.translate(at[0], at[1] + (tilt ? 0 : size[1] / 2), at[2]);
}

/** Towers that crowd round a middle and get lower away from it. */
function houses(shore: number, rng: Rng): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const walls = [0x6f7a86, 0x8a8f94, 0x9a8a78, 0x59646f, 0x7f6f66, 0xa7a49c] as const;
  for (let i = 0; i < HOUSES; i++) {
    const off = (rng.next() + rng.next() + rng.next()) * (2 / 3) - 1;
    const x = CITY.x + off * CITY.spread * 1.5;
    const z = shore + 25 + rng.next() * CITY.deep;
    const middle = Math.exp(-((off * 3.2) ** 2));
    const high = 14 + rng.next() * 26 + middle * (30 + rng.next() ** 2 * 170);
    const wide = 16 + rng.next() * 16;
    const own = rng.int(0, 4000);
    const colour = rng.pick(walls);
    const body = { colour, own, kind: Kind.Windows } as const;
    const steps = high > 90 && rng.bool(0.6);
    const foot = steps ? high * 0.68 : high;
    out.push(box({ ...body, at: [x, 0, z], size: [wide, foot, wide] }));
    if (steps)
      out.push(box({ ...body, at: [x, foot, z], size: [wide * 0.66, high - foot, wide * 0.66] }));
    if (high > 110) {
      out.push(box({ at: [x, high, z], size: [1.6, 26, 1.6], colour: 0x50565c }));
      out.push(
        box({
          at: [x, high + 26, z],
          size: [2.4, 2.4, 2.4],
          colour: 0xff2a1a,
          kind: Kind.Beacon,
          own,
        }),
      );
    }
  }
  return out;
}

/** The ground of the far shore: a quay, and low hills behind the houses. */
function ground(shore: number, rng: Rng): BufferGeometry[] {
  const out = [box({ at: [0, -3, shore + 200], size: [2600, 5, 400], colour: 0x6b7263 })];
  for (let i = 0; i < 46; i++) {
    const x = -1250 + i * 56 + rng.next() * 30;
    const high = 22 + 40 * Math.abs(Math.sin(i * 0.37)) + rng.next() * 14;
    out.push(
      box({
        at: [x, -high * 0.9, shore + 330 + rng.next() * 60],
        size: [high * 2.6, high * 2.6, high * 2.6],
        colour: 0x5d6b52,
        tilt: Math.PI / 4,
      }),
    );
  }
  return out;
}

/** A suspension bridge from the side of our bay to the far shore. */
function bridge(near: number, shore: number): BufferGeometry[] {
  const { x, wide, deck, tower, every } = BRIDGE;
  const red = 0xa8452f;
  const long = shore - near + 60;
  const middle = (near + shore) / 2;
  const out = [box({ at: [x, deck - 2.5, middle], size: [wide, 2.5, long], colour: red })];
  const span = long * 0.52;
  const towers = [middle - span / 2, middle + span / 2] as const;
  for (const z of towers) {
    for (const side of [-1, 1])
      out.push(box({ at: [x + (side * wide) / 2, -4, z], size: [3, tower + 4, 5], colour: red }));
    for (const y of [deck + 26, tower - 5])
      out.push(box({ at: [x, y, z], size: [wide, 4, 3], colour: red }));
    out.push(
      box({
        at: [x, tower + 1, z],
        size: [2.6, 2.6, 2.6],
        colour: 0xff2a1a,
        kind: Kind.Beacon,
        own: 7,
      }),
    );
  }
  /** Height of the main cable: it hangs between the towers and runs down to both ends. */
  const cable = (z: number): number => {
    const from = Math.abs(z - middle) / (span / 2);
    const low = deck + 5;
    return from <= 1
      ? low + (tower - low) * from * from
      : tower - (tower - deck) * Math.min(1, ((from - 1) * span) / (long - span));
  };
  const count = Math.floor(long / every);
  for (let i = 0; i < count; i++) {
    const [a, b] = [near - 30 + i * every, near - 30 + (i + 1) * every];
    const [ya, yb] = [cable(a), cable(b)];
    for (const side of [-1, 1]) {
      const at = x + (side * wide) / 2;
      out.push(
        box({
          at: [at, (ya + yb) / 2, (a + b) / 2],
          size: [1.1, 1.1, Math.hypot(b - a, yb - ya)],
          colour: red,
          tilt: -Math.atan2(yb - ya, b - a),
        }),
        box({ at: [at, deck, b], size: [0.5, Math.max(0.5, yb - deck), 0.5], colour: red }),
      );
    }
    out.push(
      box({ at: [x, deck + 5, b], size: [1.4, 1.4, 1.4], colour: 0xffc98a, kind: Kind.Lamp }),
    );
  }
  return out;
}

export function farShoreGeometry(o: OutskirtsLayout): BufferGeometry {
  const rng = new SeededRng('far-shore');
  const shore = o.waterZ + ACROSS;
  const parts = [...ground(shore, rng), ...houses(shore, rng), ...bridge(o.waterZ + 90, shore)];
  const all = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return all;
}

/**
 * Another city across the water, with its bridge: so the world does not end where the game does.
 * Nobody gets there, and it is seen through half a kilometre of air, so boxes with painted windows
 * are enough: one draw call.
 */
export class FarShore {
  readonly mesh: Mesh;
  private readonly night = uniform(0);
  /** The share of its windows that is lit. */
  private readonly awake = uniform(0.5);

  constructor(o: OutskirtsLayout) {
    const material = new MeshStandardNodeMaterial({ name: 'far-shore', roughness: 0.7 });
    const what = varying(attribute<'vec2'>('aWhat', 'vec2'));
    const paint = varying(attribute<'vec3'>('color', 'vec3'));
    const is = (kind: Kind) => step(what.x.sub(kind).abs(), float(0.3));
    const windows = is(Kind.Windows);
    const cell = floor(uv());
    const at = fract(uv()).sub(0.5).abs();
    const pane = step(at.x, float(0.36))
      .mul(step(at.y, float(0.33)))
      .mul(windows);
    // hash() reads whole numbers only.
    const dice = hash(cell.x.add(cell.y.mul(61)).add(what.y.round().mul(977)));
    const lit = step(dice, this.awake.mul(hash(what.y.round().add(31)).add(0.4))).mul(pane);
    const warm = mix(vec3(1, 0.68, 0.36), vec3(0.8, 0.9, 1), step(float(0.7), fract(dice.mul(37))));
    material.colorNode = vec4(mix(paint, vec3(0.16, 0.22, 0.28), pane.mul(0.75)), 1);
    const blink = time.mul(0.55).add(what.y.mul(0.37)).sin().mul(3).clamp(0, 1);
    // No two rooms are equally bright, and some houses are half asleep.
    const bright = fract(dice.mul(113)).pow(2).mul(0.8).add(0.12);
    const house = hash(what.y.round()).mul(0.8).add(0.35);
    material.emissiveNode = warm
      .mul(lit)
      .mul(bright)
      .mul(house)
      .add(paint.mul(is(Kind.Lamp)).mul(7))
      .add(paint.mul(is(Kind.Beacon)).mul(blink).mul(12))
      .mul(this.night);
    this.mesh = new Mesh(farShoreGeometry(o), material);
    this.mesh.name = 'far-shore';
  }

  setNight(night: number, hour: number): void {
    this.night.value = night;
    // Most go to bed about midnight, over there too.
    const late = hour >= 23 || hour < 5;
    this.awake.value = late ? 0.24 : 0.5;
  }
}
