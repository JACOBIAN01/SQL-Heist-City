import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
} from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, positionLocal, uniform, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createBakedColourMaterial } from '../../../render/bakedColourMaterial';
import { part } from '../../../render/bakedPart';
import { SOFT_ROUND, type LightGrid, type StreetLight } from '../../../render/LightGrid';
import {
  pointOnCable,
  SLIM_POST,
  WOOD_POST,
  type Cable,
  type LampString,
  type OverheadPlan,
  type Post,
} from './planOverhead';

const WOOD = 0x5b4632;
const STEEL = 0x3c4146;
const DRUM = 0x9aa0a2;
const CHINA = 0x6d3526;
const BULB = 0xffc276;

/** Straight pieces in one cable, and sides of each: from the street nobody can count them. */
const PIECES = 12;
const SIDES = 3;
/** The least a cable measures, for each metre it is away: about half a dot, or it would flicker. */
const LEAST = 0.0005;
/** Lamps farther than this (m) shine, but light nothing. */
const LIGHTS_FROM = 90;

/** All cables as thin tubes. `aOut` points away from the middle, so that the shader can widen them. */
export function cableGeometry(cables: readonly Cable[]): BufferGeometry {
  const ring = PIECES + 1;
  const n = cables.length * ring * SIDES;
  const position = new Float32Array(n * 3);
  const out = new Float32Array(n * 3);
  const thick = new Float32Array(n);
  const index: number[] = [];
  let v = 0;
  for (const cable of cables) {
    const [dx, dz] = [cable.to.x - cable.from.x, cable.to.z - cable.from.z];
    const long = Math.hypot(dx, dz) || 1;
    /** Level, and square to the cable. */
    const [sx, sz] = [-dz / long, dx / long];
    const first = v;
    for (let i = 0; i < ring; i++) {
      const p = pointOnCable(cable, i / PIECES);
      for (let k = 0; k < SIDES; k++, v++) {
        const a = (k / SIDES) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        position.set([p.x, p.y, p.z], v * 3);
        out.set([sx * c, s, sz * c], v * 3);
        thick[v] = cable.thick;
      }
    }
    for (let i = 0; i < PIECES; i++)
      for (let k = 0; k < SIDES; k++) {
        const a = first + i * SIDES + k;
        const b = first + i * SIDES + ((k + 1) % SIDES);
        index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
      }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(out, 3));
  g.setAttribute('aThick', new BufferAttribute(thick, 1));
  g.setIndex(index);
  return g;
}

function cableMaterial(): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({
    name: 'cables',
    color: 0x0c0c0d,
    roughness: 0.7,
    side: 2,
  });
  const away = positionLocal.sub(cameraPosition).length();
  const half = attribute<'float'>('aThick', 'float').max(away.mul(LEAST));
  material.positionNode = positionLocal.add(vec3(attribute<'vec3'>('normal', 'vec3')).mul(half));
  return material;
}

const move = (g: BufferGeometry, x: number, z: number) => g.translate(x, 0, z);

function woodPost(drum: boolean): BufferGeometry[] {
  const { height, arm, reach } = WOOD_POST;
  const out = [
    part(new CylinderGeometry(0.11, 0.16, height, 9), WOOD, [0, height / 2, 0]),
    part(new BoxGeometry(reach * 2 + 0.3, 0.12, 0.1), WOOD, [0, arm, 0.1]),
    // Steps to climb, and the pipe the cable comes down in.
    part(new CylinderGeometry(0.035, 0.035, 3.2, 6), STEEL, [0.15, 1.6, 0.06]),
  ];
  for (const x of [-reach, 0.35, reach])
    out.push(part(new CylinderGeometry(0.035, 0.055, 0.2, 7), CHINA, [x, arm + 0.14, 0.1]));
  for (let y = 2.6; y < arm - 1.6; y += 0.45)
    out.push(
      part(new BoxGeometry(0.34, 0.025, 0.025), STEEL, [0, y, y % 0.9 < 0.45 ? 0.05 : -0.05]),
    );
  if (drum) {
    out.push(
      part(new CylinderGeometry(0.27, 0.27, 0.85, 12), DRUM, [0.42, arm - 0.85, 0]),
      part(new CylinderGeometry(0.29, 0.29, 0.05, 12), DRUM, [0.42, arm - 0.42, 0]),
    );
    for (const z of [-0.12, 0.12])
      out.push(part(new CylinderGeometry(0.03, 0.04, 0.2, 6), CHINA, [0.42, arm - 0.3, z]));
  }
  return out;
}

const slimPost = (): BufferGeometry[] => [
  part(new CylinderGeometry(0.04, 0.055, SLIM_POST.height, 8), STEEL, [0, SLIM_POST.height / 2, 0]),
  part(new CylinderGeometry(0.1, 0.12, 0.3, 8), STEEL, [0, 0.15, 0]),
];

export function postGeometry(posts: readonly Post[]): BufferGeometry {
  return mergeGeometries(
    posts.flatMap((p) =>
      (p.kind === 'wood' ? woodPost(p.drum) : slimPost()).map((g) => move(g, p.x, p.z)),
    ),
  );
}

/** A socket and a lamp for each place on the strings. */
function lampGeometry(strings: readonly LampString[]): BufferGeometry | undefined {
  const parts = strings.flatMap((s) =>
    s.bulbs.flatMap((b) => [
      part(new CylinderGeometry(0.022, 0.026, 0.07, 6), 0x111213, [b.x, b.y + 0.07, b.z]),
      part(new IcosahedronGeometry(0.052, 1), BULB, [b.x, b.y, b.z], 0, 1.6),
    ]),
  );
  return parts.length ? mergeGeometries(parts) : undefined;
}

/** Power lines on their poles, and the strings of lamps over the market (59.3): three draw calls. */
export class Overhead {
  readonly root = new Group();
  private readonly nightGlow = uniform(0);
  private readonly strings: readonly LampString[];
  private readonly light: StreetLight = {
    ...SOFT_ROUND,
    x: 0,
    y: 0,
    z: 0,
    reach: 13,
    r: 0,
    g: 0,
    b: 0,
    mains: true,
  };

  constructor(plan: OverheadPlan) {
    this.root.name = 'overhead';
    this.strings = plan.strings;
    const material = createBakedColourMaterial({
      name: 'overhead',
      nightGlow: this.nightGlow,
      roughness: 0.8,
      metalness: 0,
    });
    const posts = new Mesh(postGeometry(plan.posts), material);
    posts.castShadow = posts.receiveShadow = true;
    this.root.add(posts, new Mesh(cableGeometry(plan.cables), cableMaterial()));
    const lamps = lampGeometry(plan.strings);
    if (lamps) this.root.add(new Mesh(lamps, material));
  }

  setNight(night: number): void {
    this.nightGlow.value = night;
  }

  /** Each string near you lights the street under it: one light for all its lamps. */
  shine(into: LightGrid, at: { readonly x: number; readonly z: number }): void {
    const night = this.nightGlow.value;
    if (night < 0.05) return;
    const { light } = this;
    for (const { middle } of this.strings) {
      if (Math.hypot(middle.x - at.x, middle.z - at.z) > LIGHTS_FROM) continue;
      light.x = middle.x;
      light.y = middle.y;
      light.z = middle.z;
      light.r = 34 * night;
      light.g = 21 * night;
      light.b = 9 * night;
      into.add(light);
    }
  }
}
