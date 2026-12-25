import {
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
} from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  float,
  mix,
  positionGeometry,
  smoothstep,
  step,
  transformNormalToView,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import type { CityLayout } from '@heist/shared';
import { indoorsAt } from '../../../render/rooms';

/** Pieces there are around you, and the side of the square they are spread over (m). */
export const PIECES = 520;
const BOX = 72;
/** The way the wind blows, of length 1, and how fast it takes a light piece along (m/s). */
const WIND = { x: 0.92, z: 0.39 } as const;
const SPEED = 1.5;
/** Seconds between two gusts at the same place. */
const GUST = 9;
/** Paper, then leaves: the share of pieces that are paper. */
const PAPER = 0.22;

/**
 * How far (in seconds of full wind) a gust has carried something after `t` seconds: it stops, sets
 * off, and stops again. The shader uses the same rule.
 */
export const carried = (t: number, every = GUST): number => {
  const w = (Math.PI * 2) / every;
  return t - Math.sin(t * w) / w;
};

/**
 * Newspapers and leaves that lie about and are blown along the street (59.4).
 * Why around the camera and not all over the city: a piece that leaves the square on one side comes
 * in on the other, so five hundred of them are enough for every street there is.
 */
export class Litter {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshStandardNodeMaterial>;
  private readonly clock = uniform(0);

  constructor(city: CityLayout) {
    const square = new PlaneGeometry(1, 1, 3, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(square.index);
    for (const name of ['position', 'normal', 'uv'])
      geometry.setAttribute(name, square.getAttribute(name));
    geometry.instanceCount = PIECES;
    let seed = 777;
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    geometry.setAttribute(
      'aSeed',
      new InstancedBufferAttribute(new Float32Array(PIECES * 4).map(rnd), 4),
    );
    this.mesh = new Mesh(geometry, this.material(city));
    this.mesh.name = 'litter';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  private material(city: CityLayout): MeshStandardNodeMaterial {
    const m = new MeshStandardNodeMaterial({ name: 'litter', side: DoubleSide, roughness: 0.9 });
    const own = attribute<'vec4'>('aSeed', 'vec4');
    const paper = step(own.w, float(PAPER));
    const light = own.z.mul(0.7).add(0.3).mul(SPEED);
    const w = (Math.PI * 2) / GUST;
    // Gusts run through the street, so what lies side by side sets off together.
    const t = this.clock.add(own.x.mul(BOX).mul(0.12));
    const gone = t.sub(t.mul(w).sin().div(w)).mul(light).toVar();
    const now = t.mul(w).cos().oneMinus().mul(0.5).toVar();
    const eye = vec2(cameraPosition.x, cameraPosition.z);
    const flat = own.xy
      .add(vec2(WIND.x, WIND.z).mul(gone).sub(eye).div(BOX))
      .fract()
      .sub(0.5)
      .mul(BOX)
      .add(eye)
      .toVar();
    const { streetWidth } = city.settings;
    const [first = 0, second = 64] = city.streetLinesX;
    const pitch = second - first;
    /** Metres to the middle of the nearest street, and whether that is the road or the pavement. */
    const toStreet = flat
      .sub(first)
      .add(pitch / 2)
      .mod(pitch)
      .sub(pitch / 2)
      .abs();
    const onRoad = step(toStreet.x.min(toStreet.y), float(streetWidth / 2));
    const roll = gone.mul(own.z.mul(1.5).add(1.8)).add(own.x.mul(40));
    const hop = roll
      .sin()
      .max(0)
      .mul(now)
      .mul(mix(float(0.1), float(0.22), paper));
    const floor = mix(float(0.165), float(0.015), onRoad);
    const size = mix(own.y.mul(0.05).add(0.06), own.y.mul(0.1).add(0.25), paper).toVar();
    const bent = positionGeometry.x.mul(positionGeometry.x).mul(own.z.mul(0.9).add(0.15));
    // Lies flat at rest; turns over in the wind.
    const tip = roll.sin().mul(now).mul(1.2);
    const p = vec3(positionGeometry.x, bent, positionGeometry.y.mul(0.72)).mul(size);
    const [c, s] = [tip.cos(), tip.sin()];
    const tipped = vec3(p.x, p.y.mul(c).sub(p.z.mul(s)), p.y.mul(s).add(p.z.mul(c)));
    const a = own.w.mul(37).add(roll.mul(0.35));
    const [ca, sa] = [a.cos(), a.sin()];
    const away = flat.sub(eye).length();
    const edge = float(city.halfSize);
    const there = smoothstep(BOX * 0.36, BOX * 0.49, away)
      .oneMinus()
      .mul(indoorsAt(vec3(flat.x, 1, flat.y)).oneMinus())
      .mul(step(flat.x.abs().max(flat.y.abs()), edge));
    const turned = vec3(
      tipped.x.mul(ca).add(tipped.z.mul(sa)),
      tipped.y.add(size.mul(tip.sin().abs()).mul(0.36)),
      tipped.z.mul(ca).sub(tipped.x.mul(sa)),
    );
    // Lit like the ground it lies on, whichever side is up.
    m.normalNode = transformNormalToView(
      vec3(roll.sin().mul(now).mul(0.5), 1, positionGeometry.x.mul(0.5)),
    ).normalize();
    m.positionNode = turned.mul(there).add(vec3(flat.x, floor.add(hop), flat.y));
    // Print in columns on the paper; autumn on the leaves.
    const v = uv();
    const isPaper = varying(paper);
    const luck = varying(own.y.mul(13.7).fract());
    const lines = step(v.y.mul(26).fract(), float(0.5))
      .mul(step(v.x.mul(4).fract(), float(0.86)))
      .mul(step(v.y, float(0.78)));
    const sheet = vec3(0.62, 0.6, 0.54).mul(lines.mul(-0.4).add(1));
    const leaf = mix(vec3(0.32, 0.13, 0.03), vec3(0.42, 0.3, 0.05), luck).mul(
      v.y.sub(0.5).abs().mul(26).min(1).mul(0.35).add(0.65),
    );
    m.colorNode = mix(leaf, sheet, isPaper);
    const l = v.sub(0.5).mul(2);
    const width = l.x.mul(l.x).oneMinus().max(0).mul(l.x.mul(0.3).add(0.62));
    const inLeaf = step(l.y.abs(), width);
    const torn = step(
      v.x.mul(19).sin().mul(v.y.mul(23).sin()).mul(0.03).add(0.96),
      l.x.abs().max(l.y.abs()),
    ).oneMinus();
    m.maskNode = mix(inLeaf, torn, isPaper).greaterThan(0.5);
    return m;
  }

  /** Rain holds it down. */
  update(seconds: number, rain: number): void {
    this.clock.value += seconds * Math.max(0, 1 - rain * 1.3);
  }
}
