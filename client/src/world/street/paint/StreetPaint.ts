import { BufferAttribute, BufferGeometry, Color, Mesh } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  attribute,
  bumpMap,
  float,
  mix,
  positionWorld,
  smoothstep,
  texture,
  uv,
  varying,
  vec4,
} from 'three/tsl';
import { hollows, letItRain } from '../../../render/wetGround';
import { cellOnSheet, drawPaintSheet } from './paintSheet';
import type { Mark } from './planPaint';
import { noMotion } from '../../../render/noMotion';

/** Above the ground, so that the two never fight over a dot (m). */
const LIFT = 0.012;

export function paintGeometry(marks: readonly Mark[]): BufferGeometry {
  const n = marks.length * 4;
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const at = new Float32Array(n * 2);
  const tint = new Float32Array(n * 3);
  const what = new Float32Array(n * 2);
  const index = new Uint32Array(marks.length * 6);
  const c = new Color();
  marks.forEach((m, k) => {
    const [u0, v0, w, h] = cellOnSheet(m.cell);
    c.setHex(m.tint);
    // On the ground "right" is right of where its top points; upright, right of who looks at it.
    const [rx, rz] = m.upright ? [m.dz, -m.dx] : [-m.dz, m.dx];
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ].forEach(([a = 0, b = 0], i) => {
      const o = k * 4 + i;
      const right = (a - 0.5) * m.wide;
      const up = (b - 0.5) * m.long;
      if (m.upright) {
        position.set(
          [m.x + rx * right + m.dx * LIFT, m.y + up, m.z + rz * right + m.dz * LIFT],
          o * 3,
        );
        normal.set([m.dx, 0, m.dz], o * 3);
      } else {
        position.set(
          [m.x + rx * right + m.dx * up, m.y + LIFT, m.z + rz * right + m.dz * up],
          o * 3,
        );
        normal.set([0, 1, 0], o * 3);
      }
      at.set([u0 + a * w, v0 + b * h], o * 2);
      c.toArray(tint, o * 3);
      what.set([m.wear, m.metal ? 1 : 0], o * 2);
    });
    const o = k * 4;
    index.set([o, o + 1, o + 2, o, o + 2, o + 3], k * 6);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('uv', new BufferAttribute(at, 2));
  g.setAttribute('color', new BufferAttribute(tint, 3));
  g.setAttribute('aWhat', new BufferAttribute(what, 2));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

/** Road paint, lids, cracks, stains and sprayed walls of the whole city, in one draw call. */
export class StreetPaint {
  readonly mesh: Mesh;

  constructor(marks: readonly Mark[]) {
    this.mesh = new Mesh(paintGeometry(marks), paintMaterial());
    this.mesh.name = 'street-paint';
    this.mesh.receiveShadow = true;
  }
}

function paintMaterial(): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({
    name: 'street-paint',
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const sheet = drawPaintSheet();
  const what = varying(attribute<'vec2'>('aWhat', 'vec2'));
  const tint = varying(attribute<'vec3'>('color', 'vec3'));
  const dot = texture(sheet.colour, uv());
  const { xz } = positionWorld;
  const spots = (metres: number): Node<'float'> => texture(hollows(), xz.div(metres)).r;
  // Paint goes in flakes where wheels roll, and more in some stretches than in others.
  const flakes = spots(0.9).mul(0.5).add(spots(0.31).mul(0.5));
  const often = spots(17).mul(0.5).add(0.25);
  const left = smoothstep(0, 0.16, flakes.add(0.42).sub(what.x.mul(often.add(0.55))));
  material.colorNode = vec4(dot.rgb.mul(tint).mul(spots(3).mul(0.3).add(0.78)), 1);
  // Most of a crack's or a stain's square is empty: nothing there is worth working out its light.
  material.maskNode = dot.a.greaterThan(0.02);
  material.opacityNode = dot.a.mul(
    mix(float(1), left, what.x.greaterThan(0.001).select(float(1), float(0))),
  );
  material.metalnessNode = what.y.mul(0.55);
  material.roughnessNode = mix(float(0.82), float(0.42), what.y);
  material.normalNode = bumpMap(texture(sheet.height, uv()).r, float(1.6));
  material.mrtNode = noMotion();
  return letItRain(material);
}
