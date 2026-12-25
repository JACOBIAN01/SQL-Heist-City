import {
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Shape,
  type BufferGeometry,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** A point of an outline seen from the gun's left: metres in front of the grip, and up. */
type Point = readonly [number, number];

/** What guns are made of. */
export interface GunMaterials {
  /** Blued steel, worn plastic, oiled wood, and glass. */
  readonly steel: Material;
  readonly polymer: Material;
  readonly wood: Material;
  readonly glass: Material;
}
type Stuff = keyof GunMaterials;

/** Collects shapes per material and makes one geometry of each. */
class Workshop {
  private readonly made = new Map<Stuff, BufferGeometry[]>();

  private put(stuff: Stuff, geometry: BufferGeometry): this {
    const all = this.made.get(stuff) ?? [];
    this.made.set(stuff, all);
    // Only what every shape has, or they cannot be made one.
    const plain = geometry.index ? geometry.toNonIndexed() : geometry;
    plain.deleteAttribute('uv');
    all.push(plain);
    return this;
  }

  /** A plate cut to an outline, `wide` thick, with its edges broken. */
  cut(stuff: Stuff, wide: number, outline: readonly Point[], side = 0): this {
    const shape = new Shape();
    outline.forEach(([front, up], i) => (i ? shape.lineTo(front, up) : shape.moveTo(front, up)));
    const bevel = Math.min(0.003, wide / 4);
    const g = new ExtrudeGeometry(shape, {
      depth: wide - 2 * bevel,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelOffset: -bevel,
      bevelSegments: 2,
      curveSegments: 4,
    });
    g.translate(0, 0, -wide / 2 + bevel + side);
    return this.put(stuff, g.rotateY(Math.PI / 2));
  }

  /** A tube along the barrel, from `from` to `to` metres in front of the grip. */
  tube(stuff: Stuff, r: number, from: number, to: number, up: number, side = 0, r2 = r): this {
    const g = new CylinderGeometry(r2, r, to - from, 14);
    g.rotateX(-Math.PI / 2).translate(side, up, -(from + to) / 2);
    return this.put(stuff, g);
  }

  box(stuff: Stuff, size: readonly [number, number, number], front: number, up: number, side = 0) {
    return this.put(stuff, new BoxGeometry(...size).translate(side, up, -front));
  }

  /** The same small piece again and again along the barrel: ribs, slots, rails. */
  row(
    stuff: Stuff,
    size: readonly [number, number, number],
    from: number,
    to: number,
    count: number,
    up: number,
    side = 0,
  ): this {
    for (let i = 0; i < count; i++)
      this.box(stuff, size, from + ((to - from) * i) / Math.max(1, count - 1), up, side);
    return this;
  }

  /** The bow around the trigger, and the trigger. */
  trigger(front: number, up: number): this {
    this.box('steel', [0.008, 0.004, 0.062], front, up - 0.042);
    this.box('steel', [0.008, 0.044, 0.004], front + 0.031, up - 0.021);
    return this.cut('steel', 0.006, [
      [front - 0.008, up],
      [front + 0.004, up],
      [front + 0.002, up - 0.017],
      [front + 0.008, up - 0.03],
      [front + 0.002, up - 0.031],
      [front - 0.006, up - 0.016],
    ]);
  }

  done(): ReadonlyMap<Stuff, BufferGeometry> {
    return new Map([...this.made].map(([stuff, all]) => [stuff, mergeGeometries(all)] as const));
  }
}

/** A short black submachine gun with a folding stock and a long straight magazine. */
const smg = () =>
  new Workshop()
    .cut('polymer', 0.034, [
      [-0.03, 0.055],
      [0.27, 0.055],
      [0.275, 0.018],
      [0.2, 0.004],
      [0.055, 0.004],
      [0.018, -0.002],
      [0.004, -0.1],
      [-0.034, -0.096],
      [-0.024, -0.004],
      [-0.034, 0.012],
    ])
    .box('steel', [0.03, 0.03, 0.27], 0.115, 0.068)
    .row('steel', [0.022, 0.005, 0.008], -0.005, 0.235, 14, 0.086)
    .cut('steel', 0.024, [
      [0.125, 0.008],
      [0.165, 0.008],
      [0.181, -0.165],
      [0.143, -0.168],
    ])
    .row('steel', [0.027, 0.004, 0.036], 0.156, 0.156, 1, -0.145)
    .tube('steel', 0.009, 0.26, 0.335, 0.045)
    .tube('steel', 0.0135, 0.315, 0.345, 0.045)
    .box('steel', [0.006, 0.026, 0.006], 0.245, 0.1)
    .box('steel', [0.018, 0.02, 0.01], -0.012, 0.097)
    .box('steel', [0.006, 0.012, 0.02], 0.1, 0.058, 0.021)
    .cut('steel', 0.01, [
      [-0.034, 0.05],
      [-0.215, 0.046],
      [-0.215, -0.06],
      [-0.2, -0.062],
      [-0.2, 0.034],
      [-0.034, 0.036],
    ])
    .box('polymer', [0.03, 0.115, 0.014], -0.214, -0.006)
    .trigger(0.055, 0.004)
    .done();

/** A pump shotgun: long barrel over its magazine tube, walnut stock and fore-end. */
const shotgun = () =>
  new Workshop()
    .cut('steel', 0.036, [
      [-0.055, 0.046],
      [-0.03, 0.062],
      [0.15, 0.062],
      [0.16, 0.05],
      [0.16, 0.002],
      [-0.02, 0.002],
      [-0.05, 0.02],
    ])
    .tube('steel', 0.0115, 0.15, 0.66, 0.047)
    .tube('steel', 0.0128, 0.15, 0.55, 0.018)
    .tube('steel', 0.0148, 0.54, 0.566, 0.018)
    .box('steel', [0.008, 0.004, 0.5], 0.4, 0.061)
    .row('steel', [0.005, 0.006, 0.006], 0.17, 0.63, 16, 0.058)
    .tube('steel', 0.0035, 0.648, 0.656, 0.068)
    .box('steel', [0.004, 0.018, 0.07], 0.07, 0.04, 0.0175)
    .tube('wood', 0.0245, 0.245, 0.445, 0.022, 0, 0.0225)
    .row('wood', [0.051, 0.03, 0.004], 0.265, 0.425, 13, 0.018)
    .cut('wood', 0.034, [
      [-0.045, 0.044],
      [-0.1, 0.036],
      [-0.35, 0.02],
      [-0.352, -0.098],
      [-0.34, -0.104],
      [-0.13, -0.036],
      [-0.055, -0.03],
      [-0.012, -0.024],
      [0.0, 0.002],
      [-0.03, 0.004],
    ])
    .cut('polymer', 0.035, [
      [-0.349, 0.021],
      [-0.366, 0.02],
      [-0.368, -0.1],
      [-0.35, -0.101],
    ])
    .trigger(0.042, 0.002)
    .done();

/** An assault rifle: curved magazine, wooden furniture, gas tube over the barrel. */
const rifle = () =>
  new Workshop()
    .cut('steel', 0.034, [
      [-0.05, 0.05],
      [-0.04, 0.072],
      [0.15, 0.076],
      [0.225, 0.062],
      [0.225, 0.004],
      [0.06, 0.0],
      [-0.05, 0.004],
    ])
    // The magazine bows forward.
    .cut('steel', 0.024, [
      [0.08, 0.004],
      [0.142, 0.004],
      [0.158, -0.07],
      [0.19, -0.142],
      [0.216, -0.18],
      [0.158, -0.204],
      [0.124, -0.15],
      [0.094, -0.07],
    ])
    .cut('polymer', 0.03, [
      [-0.022, 0.004],
      [0.018, 0.004],
      [0.004, -0.045],
      [-0.012, -0.104],
      [-0.052, -0.098],
      [-0.034, -0.04],
    ])
    .cut('wood', 0.044, [
      [0.225, 0.052],
      [0.235, 0.058],
      [0.41, 0.05],
      [0.415, 0.008],
      [0.33, -0.004],
      [0.232, 0.002],
    ])
    .tube('wood', 0.0155, 0.235, 0.4, 0.07)
    .tube('steel', 0.009, 0.4, 0.47, 0.066)
    .tube('steel', 0.0085, 0.4, 0.665, 0.034)
    .cut('steel', 0.016, [
      [0.45, 0.076],
      [0.485, 0.05],
      [0.485, 0.024],
      [0.455, 0.024],
    ])
    .cut('steel', 0.01, [
      [0.585, 0.034],
      [0.592, 0.092],
      [0.606, 0.092],
      [0.62, 0.034],
    ])
    .tube('steel', 0.0135, 0.625, 0.69, 0.034, 0, 0.0125)
    .tube('steel', 0.003, 0.41, 0.63, 0.014)
    .cut('steel', 0.02, [
      [0.165, 0.07],
      [0.17, 0.088],
      [0.2, 0.088],
      [0.225, 0.066],
    ])
    .box('steel', [0.014, 0.009, 0.024], 0.12, 0.052, 0.022)
    .box('steel', [0.004, 0.012, 0.09], 0.03, 0.036, 0.0185)
    .cut('wood', 0.036, [
      [-0.045, 0.05],
      [-0.09, 0.046],
      [-0.27, 0.036],
      [-0.28, -0.074],
      [-0.262, -0.082],
      [-0.1, 0.002],
      [-0.045, 0.006],
    ])
    .cut('steel', 0.037, [
      [-0.268, 0.037],
      [-0.283, 0.036],
      [-0.293, -0.076],
      [-0.277, -0.077],
    ])
    .trigger(0.048, 0.002)
    .done();

/** Until the scanned pistol and sniper rifle have come, these stand in for them. */
const pistol = () =>
  new Workshop()
    .cut('steel', 0.028, [
      [-0.045, 0.066],
      [0.155, 0.066],
      [0.158, 0.036],
      [-0.045, 0.036],
    ])
    .cut('polymer', 0.026, [
      [-0.05, 0.038],
      [0.15, 0.038],
      [0.145, 0.022],
      [0.03, 0.014],
      [0.012, -0.066],
      [-0.034, -0.062],
      [-0.03, 0.012],
    ])
    .trigger(0.04, 0.018)
    .done();
const sniper = () =>
  new Workshop()
    .cut('wood', 0.036, [
      [-0.04, 0.03],
      [0.42, 0.034],
      [0.42, 0.012],
      [0.05, -0.004],
      [-0.03, -0.04],
      [-0.1, -0.03],
      [-0.32, -0.09],
      [-0.32, 0.02],
      [-0.1, 0.022],
    ])
    .tube('steel', 0.011, 0, 0.88, 0.046)
    .tube('steel', 0.016, 0.02, 0.24, 0.098)
    .tube('glass', 0.0145, 0.238, 0.242, 0.098)
    .trigger(0.045, 0.002)
    .done();

const SHAPES: Readonly<Record<string, () => ReadonlyMap<Stuff, BufferGeometry>>> = {
  pistol,
  smg,
  shotgun,
  rifle,
  sniper,
};

const cut = new Map<string, ReadonlyMap<Stuff, BufferGeometry>>();

/**
 * The parts of a gun by what they are made of, or undefined for an id with no gun. Grip at the
 * origin, barrel along −z, so any gun sits in a hand the same way.
 * Pattern: Flyweight — Why: a hundred players carry five kinds of gun; each kind is made once.
 */
export function gunParts(id: string): ReadonlyMap<Stuff, BufferGeometry> | undefined {
  const known = cut.get(id);
  if (known) return known;
  const make = Object.hasOwn(SHAPES, id) ? SHAPES[id] : undefined;
  if (!make) return undefined;
  const parts = make();
  cut.set(id, parts);
  return parts;
}
