import {
  BoxGeometry,
  BufferAttribute,
  CircleGeometry,
  Color,
  CylinderGeometry,
  PlaneGeometry,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Part } from './signMaterial';

type At = readonly [number, number, number];
const STEEL = 0x5a6066;
const BLACK = 0x15171a;
/** Height of the arm over the road, and how far it reaches: past the middle of the lane (m). */
export const ARM = { height: 5.9, reach: 4.6, head: 4.05 } as const;

function piece(
  g: BufferGeometry,
  colour: number,
  at: At,
  part = Part.Plain,
  tilt = 0,
): BufferGeometry {
  if (tilt) g.rotateZ(tilt);
  g.translate(...at);
  const n = g.getAttribute('position').count;
  const c = new Color(colour);
  const tint = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(tint, i * 3);
  g.setAttribute('color', new BufferAttribute(tint, 3));
  g.setAttribute('aPart', new BufferAttribute(new Float32Array(n).fill(part), 1));
  return g;
}

const box = (w: number, h: number, d: number, colour: number, at: At) =>
  piece(new BoxGeometry(w, h, d), colour, at);

/** Three lamps in a black box with a hood over each, facing +z. */
function head(x: number, y: number, z: number): BufferGeometry[] {
  const out = [
    box(0.5, 1.22, 0.03, BLACK, [x, y, z - 0.02]),
    box(0.34, 1.06, 0.2, BLACK, [x, y, z + 0.08]),
  ];
  [Part.Red, Part.Amber, Part.Green].forEach((part, i) => {
    const at = y + 0.34 - i * 0.34;
    const colour = [0xd8201a, 0xe89a16, 0x18c060][i] ?? 0;
    out.push(piece(new CircleGeometry(0.125, 20), colour, [x, at, z + 0.185], part));
    const hood = new CylinderGeometry(0.14, 0.14, 0.2, 12, 1, true, Math.PI * 0.55, Math.PI * 0.9);
    hood.rotateX(Math.PI / 2).rotateZ(Math.PI);
    out.push(piece(hood, BLACK, [x, at, z + 0.27]));
  });
  return out;
}

/** The post stands at the origin, faces +z and reaches out over the road toward −x. */
export function signalGeometry(): BufferGeometry {
  const { height, reach, head: over } = ARM;
  const arm = new CylinderGeometry(0.05, 0.09, reach, 10);
  return mergeGeometries([
    piece(new CylinderGeometry(0.09, 0.13, height + 0.5, 14), STEEL, [0, height / 2, 0]),
    piece(new CylinderGeometry(0.2, 0.24, 0.35, 14), STEEL, [0, 0.17, 0]),
    piece(arm, STEEL, [-reach / 2, height, 0], Part.Plain, Math.PI / 2 - 0.02),
    ...head(-over, height - 0.1, 0.1),
    ...head(-0.02, 3.4, 0.16),
    // For people on foot, at the height of a face.
    box(0.34, 0.36, 0.16, BLACK, [0.02, 2.5, 0.2]),
    piece(new PlaneGeometry(0.28, 0.28), 0xffffff, [0.02, 2.5, 0.285], Part.Foot),
    // The button to ask for it.
    box(0.1, 0.16, 0.05, 0xd8b21c, [0, 1.1, 0.14]),
    box(1.86, 0.36, 0.03, STEEL, [-1.5, height - 0.32, 0]),
    piece(new PlaneGeometry(1.84, 0.34), 0xffffff, [-1.5, height - 0.32, 0.02], Part.Plate),
  ]) as BufferGeometry;
}

/** The signal as seen from the next street: a post, an arm, two boxes and their lamps. */
export function farSignalGeometry(): BufferGeometry {
  const { height, reach, head: over } = ARM;
  const lamps = (x: number, y: number, z: number) => [
    box(0.5, 1.22, 0.2, BLACK, [x, y, z]),
    ...[Part.Red, Part.Amber, Part.Green].map((part, i) =>
      piece(
        new PlaneGeometry(0.23, 0.23),
        [0xd8201a, 0xe89a16, 0x18c060][i] ?? 0,
        [x, y + 0.34 - i * 0.34, z + 0.12],
        part,
      ),
    ),
  ];
  return mergeGeometries([
    box(0.18, height + 0.2, 0.18, STEEL, [0, height / 2, 0]),
    box(reach, 0.12, 0.12, STEEL, [-reach / 2, height, 0]),
    ...lamps(-over, height - 0.1, 0.1),
    ...lamps(-0.02, 3.4, 0.16),
    piece(new PlaneGeometry(1.84, 0.34), 0xffffff, [-1.5, height - 0.32, 0.08], Part.Plate),
  ]) as BufferGeometry;
}

/** A plate on a thin post, facing +z. */
export function signGeometry(): BufferGeometry {
  return mergeGeometries([
    piece(new CylinderGeometry(0.03, 0.035, 2.7, 8), 0x8b9094, [0, 1.35, 0]),
    box(0.5, 0.5, 0.015, 0x8b9094, [0, 2.4, 0.035]),
    piece(new PlaneGeometry(0.49, 0.49), 0xffffff, [0, 2.4, 0.045], Part.Plate),
  ]) as BufferGeometry;
}
