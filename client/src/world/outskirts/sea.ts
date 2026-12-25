import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  cameraPosition,
  cameraViewMatrix,
  float,
  mix,
  positionGeometry,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { OutskirtsLayout } from '@heist/shared';
import { hollows } from '../../render/wetGround';
import { WIND_WAY } from '../../render/wind';
import { ACROSS } from './FarShore';
import { lateAt, seaClock, WAVE_EVERY } from './shore';
import { noMotion } from '../../render/noMotion';

/** The water reaches the far shore, and far to both sides (m). */
const OUT = ACROSS + 10;
const WIDE = 900;
/** The surface lies this little below the beach. */
const LEVEL = -0.12;
/** From here on out (m) the water is drawn flat: its waves are smaller than a dot. */
export const SHAPED = 130;

/** Lines of the sea's net: close together where waves break, far apart on the horizon. */
export function seaLines(halfSize: number): { xs: number[]; zs: number[] } {
  const xs: number[] = [];
  const inner = halfSize + 40;
  for (let x = -inner; x <= inner; x += 2.6) xs.push(x);
  for (let k = 1; k <= 8; k++) {
    const x = inner + (WIDE - 40) * (k / 8) ** 2;
    xs.push(x);
    xs.unshift(-x);
  }
  const zs: number[] = [];
  for (let z = -1; z < 26; z += 0.55) zs.push(z);
  for (let z = 26; z < SHAPED; z += 2.2) zs.push(z);
  for (let k = 0; k <= 8; k++) zs.push(SHAPED + (OUT - SHAPED) * (k / 8) ** 2);
  return { xs, zs };
}

function net(halfSize: number): BufferGeometry {
  const { xs, zs } = seaLines(halfSize);
  const position = new Float32Array(xs.length * zs.length * 3);
  zs.forEach((z, j) => xs.forEach((x, i) => position.set([x, 0, z], (j * xs.length + i) * 3)));
  const index: number[] = [];
  for (let j = 0; j + 1 < zs.length; j++)
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = j * xs.length + i;
      index.push(a, a + xs.length, a + 1, a + 1, a + xs.length, a + xs.length + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setIndex(index);
  return g;
}

/**
 * The sea (60.4): swell that rolls in, steepens and breaks into foam before the beach, small waves
 * of the wind on top, and water you can see the sand through where it is shallow.
 */
export class Sea {
  readonly mesh: Mesh;
  private readonly storm = uniform(0);

  constructor(o: OutskirtsLayout) {
    const m = new MeshStandardNodeMaterial({ name: 'sea', metalness: 0, transparent: true });
    m.mrtNode = noMotion();
    /** Metres out from the edge of the beach, and along it. */
    const out = positionGeometry.z;
    const along = positionGeometry.x;
    const swell = this.swell(out, along).toVar();
    m.positionNode = vec3(positionGeometry.x, swell, positionGeometry.z);
    const slope = varying(
      vec2(
        this.swell(out, along.add(0.8)).sub(swell).div(0.8),
        this.swell(out.add(0.4), along).sub(swell).div(0.4),
      ),
    );
    const high = varying(swell).toVar();
    const s = varying(out).toVar();

    const at = positionWorld.xz;
    const away = positionWorld.distance(cameraPosition).toVar();
    const t = seaClock;
    const wind = vec2(WIND_WAY.x, WIND_WAY.z);
    const read = (p: Node<'vec2'>): Node<'float'> => texture(hollows(), p).r;
    /** Small waves: how a moving picture of hills and dips is tipped at this dot. */
    const ripple = (metres: number, speed: number, way: Node<'vec2'>, step: number) => {
      const p = at
        .sub(way.mul(t.mul(speed)))
        .div(metres)
        .toVar();
      const d = step / metres;
      const mid = read(p);
      return vec2(read(p.add(vec2(d, 0))).sub(mid), read(p.add(vec2(0, d))).sub(mid)).div(step);
    };
    const far = smoothstep(40, 380, away);
    const chop = ripple(17, 1.5, wind, 0.35)
      .mul(1.5)
      .add(ripple(6.1, 0.8, vec2(-0.35, -0.94), 0.16).mul(0.5))
      .mul(this.storm.mul(0.9).add(0.75))
      .mul(far.mul(0.75).oneMinus())
      .toVar();
    const tip = slope.add(chop).toVar();
    m.normalNode = cameraViewMatrix
      .transformDirection(vec3(tip.x.negate(), 1, tip.y.negate()).normalize())
      .normalize() as Node<'vec3'>;

    // Foam: on the backs of waves that break, then torn to lace behind them, and white horses in a storm.
    // Foam is a net of threads: where the picture is close to its middle, twice over.
    const thread = (metres: number, drift: number) =>
      read(at.div(metres).add(t.mul(drift)))
        .sub(0.5)
        .abs()
        .mul(-7)
        .add(1)
        .clamp(0, 1);
    const lace = thread(5.2, 0.007).mul(0.55).add(thread(1.7, -0.011).mul(0.45)).toVar();
    const breaks = smoothstep(17, 9, s).mul(smoothstep(-0.5, 2, s));
    const crest = smoothstep(0.34, 0.58, high).mul(breaks);
    const trail = smoothstep(0.45, 0.85, lace)
      .mul(smoothstep(15, 4, s))
      .mul(0.7);
    const horses = smoothstep(
      0.71,
      0.78,
      read(at.sub(wind.mul(t.mul(1.5))).div(31))
        .mul(0.6)
        .add(lace.mul(0.4)),
    )
      .mul(this.storm)
      .mul(far.oneMinus());
    const edge = smoothstep(1.4, 0.2, s).mul(smoothstep(0.2, 0.7, lace));
    const foam = crest
      .mul(smoothstep(0.15, 0.6, lace).mul(0.6).add(0.4))
      .max(trail)
      .max(horses)
      .max(edge)
      .clamp(0, 1)
      .toVar();

    const deep = smoothstep(1, 34, s);
    const water = mix(vec3(0.05, 0.105, 0.09), vec3(0.008, 0.032, 0.044), deep)
      // The thin top of a wave lets the light through.
      .add(vec3(0.02, 0.085, 0.065).mul(high.max(0).mul(1.3)).mul(deep.oneMinus()));
    m.colorNode = vec4(mix(water, vec3(0.86, 0.9, 0.9), foam), 1);
    // Far off, the waves that are too small to draw make it look rougher instead.
    m.roughnessNode = mix(float(0.08), float(0.24), far).max(foam.mul(0.8));
    m.opacityNode = smoothstep(-0.2, 7, s).mul(0.55).add(0.42).max(foam).min(0.985);
    this.mesh = new Mesh(net(o.halfSize), m);
    this.mesh.position.set(0, LEVEL, o.waterZ);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.name = 'sea';
  }

  /** The height of the water `out` metres from the beach and `along` it: long waves that come in. */
  private swell(out: Node<'float'>, along: Node<'float'>): Node<'float'> {
    const late = lateAt(along);
    // Waves slow down and crowd together as it gets shallow: that is what makes them rise.
    const travel = out.div(out.max(0).add(26)).mul(3.1).add(out.max(0).mul(0.022));
    const turns = seaClock.add(late).div(WAVE_EVERY).add(travel);
    const up = turns
      .mul(Math.PI * 2)
      .sin()
      .mul(0.5)
      .add(0.5);
    const peak = up.pow(mix(float(4.5), float(1.6), smoothstep(6, 60, out)));
    const size = mix(float(0.62), float(0.34), smoothstep(12, 70, out))
      .mul(smoothstep(0.5, 9, out))
      .mul(this.storm.mul(0.9).add(1));
    const cross = along.mul(0.21).add(out.mul(0.16)).add(seaClock.mul(1.1)).sin().mul(0.07);
    return peak
      .mul(size)
      .add(cross.mul(smoothstep(2, 20, out)))
      .mul(smoothstep(SHAPED * 0.6, SHAPED - 4, out).oneMinus());
  }

  update(dtSeconds: number, rain = 0): void {
    seaClock.value += dtSeconds;
    this.storm.value += (rain - this.storm.value) * Math.min(1, dtSeconds * 0.3);
  }
}
