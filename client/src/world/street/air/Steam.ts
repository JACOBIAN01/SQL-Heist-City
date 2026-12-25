import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  cameraViewMatrix,
  float,
  mix,
  positionGeometry,
  smoothstep,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { LightGrid } from '../../../render/LightGrid';
import { SKY } from '../../../render/skyLight';
import { hollows } from '../../../render/wetGround';
import type { Mark } from '../paint/planPaint';
import { noMotion } from '../../../render/noMotion';

/** Of all lids, one in this many breathes. */
const ONE_IN = 3;
/** Clouds that one lid has in the air at a time, how long one lasts (s), and how high it gets (m). */
const PUFFS = 14;
const LIFE = 5.5;
const RISE = 5.2;
/** The way the wind takes it (m, over its life). */
const DRIFT = { x: 1.9, z: 0.8 } as const;
/** Steam farther than this (m) is too thin to see. */
const SEEN = 85;

/** The lids that steam: the same ones for everybody, spread evenly over the city. */
export const steamingLids = (marks: readonly Mark[]): Mark[] =>
  marks
    .filter((m) => m.cell === 'manhole' || m.cell === 'sewer')
    .filter((_, i) => i % ONE_IN === 0);

/**
 * Steam from the lids in the street (59.4). Where a cloud is follows from the clock alone, so
 * nothing is moved or sent from the processor.
 */
export class Steam {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
  private readonly clock = uniform(0);
  private readonly amount = uniform(1);

  constructor(lids: readonly { readonly x: number; readonly z: number }[], grid?: LightGrid) {
    const square = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(square.index);
    geometry.setAttribute('position', square.getAttribute('position'));
    geometry.setAttribute('uv', square.getAttribute('uv'));
    geometry.instanceCount = lids.length * PUFFS;
    const own = new Float32Array(geometry.instanceCount * 4);
    lids.forEach((lid, i) => {
      for (let k = 0; k < PUFFS; k++) {
        // Evenly apart, or a lid would cough.
        own.set(
          [lid.x, lid.z, (k + (i % 7) / 7) / PUFFS, (i * PUFFS + k) * 0.618],
          (i * PUFFS + k) * 4,
        );
      }
    });
    geometry.setAttribute('aPuff', new InstancedBufferAttribute(own, 4));
    this.mesh = new Mesh(geometry, this.material(grid));
    this.mesh.name = 'steam';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  private material(grid?: LightGrid): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial({ name: 'steam', transparent: true, depthWrite: false });
    m.mrtNode = noMotion();
    const puff = attribute<'vec4'>('aPuff', 'vec4');
    const turns = this.clock.div(LIFE).add(puff.z);
    const age = turns.fract().toVar();
    /** A number of its own for each cloud, another one every time round. */
    const luck = turns.floor().mul(0.37).add(puff.w).fract().toVar();
    const lean = vec2(luck.sub(0.5), luck.mul(7.1).fract().sub(0.5));
    const flat = puff.xy
      .add(lean.mul(age.mul(1.3).add(0.25)))
      .add(vec2(DRIFT.x, DRIFT.z).mul(age.mul(age)));
    // Fast out of the lid, then slower as it cools.
    const high = age.pow(0.72).mul(RISE).mul(luck.mul(0.5).add(0.75));
    const middle = vec3(flat.x, high.add(0.15), flat.y).toVar();
    const size = age.mul(1.6).add(0.22).mul(luck.mul(0.4).add(0.8));
    const view = cameraViewMatrix.transpose();
    const right = view.mul(vec4(1, 0, 0, 0)).xyz;
    const up = view.mul(vec4(0, 1, 0, 0)).xyz;
    m.positionNode = middle
      .add(vec3(right).mul(positionGeometry.x.mul(size)))
      .add(vec3(up).mul(positionGeometry.y.mul(size)));
    const sky = mix(SKY.horizon, SKY.zenith, 0.35).mul(1.15);
    const lit: Node<'vec3'> = grid ? sky.add(grid.lightAt(middle).mul(0.16)) : sky;
    m.colorNode = varying(lit);
    // Two layers of the same noise that slide past each other: its edge keeps curling.
    const at = uv()
      .mul(0.42)
      .add(varying(vec2(luck, luck.mul(3.7).fract())));
    const curl = texture(hollows(), at.sub(vec2(0, varying(age).mul(0.22)))).r.mul(
      texture(hollows(), at.mul(1.9).add(varying(age).mul(0.13))).r,
    );
    const round = smoothstep(0.15, 1, uv().sub(0.5).length().mul(2)).oneMinus();
    const away = middle.sub(cameraPosition).length();
    // Not right in your face, and not far off.
    const seen = smoothstep(0.6, 3, away).mul(smoothstep(SEEN * 0.6, SEEN, away).oneMinus());
    const fade = smoothstep(0, 0.08, age).mul(float(1).sub(age).pow(1.4)).mul(seen);
    m.opacityNode = round
      .mul(smoothstep(0.1, 0.4, curl))
      .mul(varying(fade))
      .mul(this.amount)
      .mul(0.75);
    return m;
  }

  /** `time` in seconds. Cold and damp make more of it to see. */
  update(time: number, night: number, rain: number): void {
    this.clock.value = time % (LIFE * 1000);
    this.amount.value = 0.62 + 0.25 * night + 0.35 * rain;
  }
}
