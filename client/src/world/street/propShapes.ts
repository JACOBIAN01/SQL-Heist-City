import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { part } from '../../render/bakedPart';
import type { PropKind } from './planStreet';
import { signalGeometry, signGeometry } from './signs/signShapes';

type At = readonly [number, number, number];
const IRON = 0x24282c;
const WOOD = 0x7a5230;

const box = (w: number, h: number, d: number, color: number, at: At, glow = 0): BufferGeometry =>
  part(new BoxGeometry(w, h, d), color, at, 0, glow);
const pole = (r: number, height: number, color: number, at: At, sides = 6): BufferGeometry =>
  part(new CylinderGeometry(r * 0.8, r, height, sides), color, at);
const blob = (r: number, color: number, at: At): BufferGeometry =>
  part(new IcosahedronGeometry(r, 0), color, at);

/** Height of a lamp's light (m), and how far it reaches out over the road. */
export const LAMP = { height: 5.2, reach: 1.5 } as const;

/**
 * What stands on the sidewalks, from simple shapes in code: nothing to download, and each kind is
 * one geometry however often it is drawn. +z is toward the road; a bench has its back to it.
 */
const SHAPES: Readonly<Record<Exclude<PropKind, 'signal' | 'sign'>, () => BufferGeometry[]>> = {
  lamp: () => [
    pole(0.09, LAMP.height, IRON, [0, LAMP.height / 2, 0]),
    pole(0.16, 0.5, IRON, [0, 0.25, 0]),
    box(0.07, 0.07, LAMP.reach, IRON, [0, LAMP.height, LAMP.reach / 2]),
    box(0.26, 0.1, 0.6, IRON, [0, LAMP.height - 0.02, LAMP.reach]),
    box(0.2, 0.05, 0.5, 0xffd9a0, [0, LAMP.height - 0.09, LAMP.reach], 1),
  ],
  tree: () => [
    box(1, 0.06, 1, 0x3b2c20, [0, 0.16, -0.1]),
    pole(0.14, 2.4, 0x5a4330, [0, 1.2, -0.1], 5),
    blob(1.25, 0x3f6b35, [0, 3.2, -0.1]),
    blob(0.95, 0x4d7c3c, [0.5, 3.9, 0.15]),
    blob(0.85, 0x355c2e, [-0.5, 3.8, -0.4]),
  ],
  bench: () => [
    box(1.7, 0.06, 0.45, WOOD, [0, 0.6, 0]),
    box(1.7, 0.4, 0.05, WOOD, [0, 0.9, 0.24]),
    box(0.07, 0.45, 0.45, IRON, [-0.7, 0.38, 0]),
    box(0.07, 0.45, 0.45, IRON, [0.7, 0.38, 0]),
  ],
  bin: () => [
    pole(0.28, 0.85, 0x2f5d46, [0, 0.57, 0], 8),
    part(new ConeGeometry(0.32, 0.2, 8), IRON, [0, 1.09, 0]),
  ],
  hydrant: () => [
    pole(0.16, 0.6, 0xb3302a, [0, 0.45, 0], 8),
    blob(0.17, 0xb3302a, [0, 0.78, 0]),
    box(0.46, 0.12, 0.12, 0xc9c2b4, [0, 0.55, 0]),
  ],
  bollard: () => [
    pole(0.11, 0.8, IRON, [0, 0.55, 0], 8),
    pole(0.118, 0.12, 0xe0a52a, [0, 0.85, 0], 8),
  ],
  crates: () => [
    box(0.8, 0.8, 0.8, 0x9a6d3c, [-0.35, 0.55, -0.1]),
    box(0.7, 0.7, 0.7, 0x86592c, [0.5, 0.5, 0]),
    box(0.6, 0.6, 0.6, 0xab7d48, [-0.2, 1.25, -0.1]),
  ],
  stall: () => [
    box(2, 0.75, 0.8, WOOD, [0, 0.55, -0.1]),
    box(0.55, 0.14, 0.6, 0xd98a2b, [-0.65, 0.98, -0.1]),
    box(0.55, 0.14, 0.6, 0x4f8f3a, [0, 0.98, -0.1]),
    box(0.55, 0.14, 0.6, 0xb8342a, [0.65, 0.98, -0.1]),
    pole(0.04, 2.2, IRON, [-0.95, 1.25, 0.3], 5),
    pole(0.04, 2.2, IRON, [0.95, 1.25, 0.3], 5),
    part(new BoxGeometry(2.2, 0.06, 1.3), 0xd8d2c4, [0, 2.35, 0], 0.18),
  ],
  newsbox: () => [
    box(0.45, 0.9, 0.4, 0x2f5f9a, [-0.28, 0.65, 0]),
    box(0.45, 0.9, 0.4, 0xb7402f, [0.28, 0.65, 0]),
    box(0.36, 0.35, 0.02, 0xe8e4d8, [-0.28, 0.85, 0.21]),
    box(0.36, 0.35, 0.02, 0xe8e4d8, [0.28, 0.85, 0.21]),
  ],
};

export function propGeometry(kind: PropKind): BufferGeometry {
  if (kind === 'signal') return signalGeometry();
  if (kind === 'sign') return signGeometry();
  return mergeGeometries(SHAPES[kind]()) as BufferGeometry;
}

/** An awning a metre wide, stretched to the shop's width when placed; tinted per shop. */
export function awningGeometry(): BufferGeometry {
  return mergeGeometries([
    part(new BoxGeometry(1, 0.05, 1.15), 0xffffff, [0, 2.75, 0.52], 0.28),
    box(1, 0.22, 0.03, 0xe6e6e6, [0, 2.5, 1.06]),
  ]) as BufferGeometry;
}
