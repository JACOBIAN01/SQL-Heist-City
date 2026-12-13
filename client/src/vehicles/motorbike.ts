import {
  BoxGeometry,
  BufferAttribute,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  TorusGeometry,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const MOTORBIKE = 'Motorbike';
const WHEEL_RADIUS = 0.31;
/** Axles, ahead of and behind the middle (the bike faces −z). */
const FRONT_AXLE = -0.75;
const BACK_AXLE = 0.72;
const PAINT = 0xb3261e;
const DARK = 0x17181b;
const METAL = 0x8d9299;

/** A shape in one colour with the same attributes as the car file (baked colours, lamp flag, no normals). */
function part(
  geometry: BufferGeometry,
  color: number,
  at: readonly [number, number, number],
  tilt = 0,
  glow = 0,
): BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  if (tilt) g.rotateX(tilt);
  g.translate(...at);
  const n = g.getAttribute('position').count;
  const c = new Color(color);
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.setAttribute('_glow', new BufferAttribute(new Float32Array(n).fill(glow), 1));
  return g;
}

function wheel(name: string, z: number): Mesh {
  const tyre = new TorusGeometry(WHEEL_RADIUS - 0.07, 0.07, 6, 16).rotateY(Math.PI / 2);
  const hub = new CylinderGeometry(0.08, 0.08, 0.12, 8).rotateZ(Math.PI / 2);
  const spoke = new BoxGeometry(0.03, (WHEEL_RADIUS - 0.08) * 2, 0.04);
  const spokes = [0, Math.PI / 3, -Math.PI / 3].map((a) =>
    part(spoke.clone().rotateX(a), METAL, [0, 0, 0]),
  );
  const mesh = new Mesh(
    mergeGeometries([part(tyre, DARK, [0, 0, 0]), part(hub, METAL, [0, 0, 0]), ...spokes]),
    new MeshBasicMaterial(),
  );
  mesh.name = `${MOTORBIKE}_${name}`;
  mesh.position.set(0, WHEEL_RADIUS, z);
  return mesh;
}

/**
 * The motorbike (41.8), built from simple shapes in code: the car pack has none, and this costs
 * nothing to download. Same parts and names as a car of the file, so CarModel draws it like one.
 */
export function motorbikeTemplate(): Group {
  const bike = new Group();
  bike.name = MOTORBIKE;
  const b = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
  const bar = (r: number, l: number) => new CylinderGeometry(r, r, l, 7);
  const body = new Mesh(
    mergeGeometries([
      part(b(0.26, 0.3, 0.5), DARK, [0, 0.45, 0]), // engine
      part(b(0.3, 0.2, 0.55), PAINT, [0, 0.78, -0.18], 0.12), // tank
      part(b(0.26, 0.09, 0.72), DARK, [0, 0.76, 0.42]), // seat
      part(b(0.2, 0.12, 0.34), PAINT, [0, 0.78, 0.86], -0.3), // tail
      part(b(0.09, 0.1, 0.8), METAL, [0, 0.4, 0.42]), // swing arm
      part(bar(0.045, 0.75), METAL, [-0.1, 0.62, -0.62], -0.38), // fork
      part(bar(0.045, 0.75), METAL, [0.1, 0.62, -0.62], -0.38),
      part(bar(0.025, 0.66).rotateZ(Math.PI / 2), DARK, [0, 0.99, -0.45]), // handlebar
      part(b(0.26, 0.24, 0.16), PAINT, [0, 0.86, -0.66], 0.35), // fairing
      part(b(0.16, 0.12, 0.04), 0xfff3cf, [0, 0.82, -0.77], 0, 1), // headlamp
      part(b(0.14, 0.05, 0.04), 0xd8261c, [0, 0.8, 1.04], 0, 1), // tail lamp
      part(bar(0.05, 0.7), METAL, [0.17, 0.34, 0.5], Math.PI / 2 - 0.12), // exhaust
    ]),
    new MeshBasicMaterial(),
  );
  body.name = `${MOTORBIKE}_body`;
  bike.add(body, wheel('wheel_fl', FRONT_AXLE), wheel('wheels_back', BACK_AXLE));
  return bike;
}
