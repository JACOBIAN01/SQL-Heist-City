import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Shape, ShapeGeometry } from 'three';
import { pictureOf } from './bankPictures';

/** The outline of something turned on a lathe: how far from the axis, and how far along it (m). */
export type Outline = readonly (readonly [radius: number, z: number])[];

/** One repeat of the brushed steel: a turned part takes a whole number of them round. */
const GRAIN = pictureOf('brushed').metres;

/**
 * A part turned about z. Every step of its outline is its own face with sharp edges, as steel is
 * cut; round them off with a short step. Go along the outline so that the metal is on the left.
 */
export function turned(outline: Outline, sides = 96): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  let along = 0;
  for (let k = 0; k + 1 < outline.length; k++) {
    const [r0, z0] = outline[k] as [number, number];
    const [r1, z1] = outline[k + 1] as [number, number];
    const length = Math.hypot(r1 - r0, z1 - z0);
    if (length < 1e-6) continue;
    const [nr, nz] = [(z1 - z0) / length, -(r1 - r0) / length];
    const round = Math.max(1, Math.round((Math.PI * (r0 + r1)) / GRAIN)) * GRAIN;
    const first = position.length / 3;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      position.push(c * r0, s * r0, z0, c * r1, s * r1, z1);
      normal.push(c * nr, s * nr, nz, c * nr, s * nr, nz);
      uv.push((i / sides) * round, along, (i / sides) * round, along + length);
    }
    for (let i = 0; i < sides; i++) {
      const a = first + i * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    along += length;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** Lays the picture of a part in metres, from whichever side each of its faces looks to. */
export function inMetres<G extends BufferGeometry>(g: G): G {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) {
    const [ax, ay, az] = [n.getX(i), n.getY(i), n.getZ(i)].map(Math.abs) as [
      number,
      number,
      number,
    ];
    if (ay > ax && ay > az) uv.setXY(i, p.getX(i), p.getZ(i));
    else if (ax > az) uv.setXY(i, p.getZ(i), p.getY(i));
    else uv.setXY(i, p.getX(i), p.getY(i));
  }
  return g;
}

export const block = (w: number, h: number, d: number): BoxGeometry =>
  inMetres(new BoxGeometry(w, h, d));

/** A flat plate facing +z, `w` × `h` round the middle, with a round hole of `radius` at `holeY`. */
export function plateWithHole(w: number, h: number, radius: number, holeY: number): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(-w / 2, -h / 2).lineTo(w / 2, -h / 2);
  shape
    .lineTo(w / 2, h / 2)
    .lineTo(-w / 2, h / 2)
    .closePath();
  const hole = new Shape();
  hole.absarc(0, holeY, radius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return inMetres(new ShapeGeometry(shape, 64));
}
