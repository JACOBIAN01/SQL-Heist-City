import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { Aabb } from '@heist/shared';

export type Vec3 = readonly [number, number, number];
export interface Rect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** One face of a box: its corners, outward normal and centre. */
export interface Face {
  readonly corners: readonly Vec3[];
  readonly n: Vec3;
  readonly centre: Vec3;
}

const cross = (a: Vec3, b: Vec3, c: Vec3): Vec3 => {
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
};

/** Triangles for one surface, gathered from every face drawn with it. Their picture is laid in metres. */
export class SurfaceBatch {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];

  /** Adds a quad (corners in order around it) facing `n`; flips the winding if needed. */
  quad(corners: readonly Vec3[], n: Vec3): void {
    const [a, b, c, d] = corners as [Vec3, Vec3, Vec3, Vec3];
    this.triangle(a, b, c, n);
    this.triangle(a, c, d, n);
  }

  triangle(a: Vec3, b: Vec3, c: Vec3, n: Vec3): void {
    const x = cross(a, b, c);
    const size = Math.hypot(...x);
    if (size < 1e-10) return;
    const front = x[0] * n[0] + x[1] * n[1] + x[2] * n[2] >= 0;
    const flat = Math.abs(n[1]) > 0.7;
    const alongZ = Math.abs(n[0]) > Math.abs(n[2]);
    for (const p of front ? [a, b, c] : [a, c, b]) {
      this.position.push(p[0], p[1], p[2]);
      this.normal.push(n[0], n[1], n[2]);
      if (flat) this.uv.push(p[0], p[2]);
      else this.uv.push(alongZ ? p[2] : p[0], p[1]);
    }
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    return g;
  }
}

export function facesOf(b: Aabb): Face[] {
  const { minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1 } = b;
  const [cx, cy, cz] = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  const face = (n: Vec3, centre: Vec3, ...corners: Vec3[]): Face => ({ n, centre, corners });
  return [
    face([1, 0, 0], [x1, cy, cz], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]),
    face([-1, 0, 0], [x0, cy, cz], [x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]),
    face([0, 0, 1], [cx, cy, z1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]),
    face([0, 0, -1], [cx, cy, z0], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]),
    face([0, 1, 0], [cx, y1, cz], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]),
    face([0, -1, 0], [cx, y0, cz], [x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0]),
  ];
}

/** `r` minus `cut`: up to four rectangles. */
export function subtractRect(r: Rect, cut: Rect): Rect[] {
  const minX = Math.max(r.minX, cut.minX);
  const maxX = Math.min(r.maxX, cut.maxX);
  const minZ = Math.max(r.minZ, cut.minZ);
  const maxZ = Math.min(r.maxZ, cut.maxZ);
  if (minX >= maxX || minZ >= maxZ) return [r];
  const out: Rect[] = [];
  if (r.minZ < minZ) out.push({ ...r, maxZ: minZ });
  if (maxZ < r.maxZ) out.push({ ...r, minZ: maxZ });
  if (r.minX < minX) out.push({ minX: r.minX, maxX: minX, minZ, maxZ });
  if (maxX < r.maxX) out.push({ minX: maxX, maxX: r.maxX, minZ, maxZ });
  return out;
}

export function intersectRect(a: Rect, b: Rect): Rect | undefined {
  const r = {
    minX: Math.max(a.minX, b.minX),
    maxX: Math.min(a.maxX, b.maxX),
    minZ: Math.max(a.minZ, b.minZ),
    maxZ: Math.min(a.maxZ, b.maxZ),
  };
  return r.minX < r.maxX && r.minZ < r.maxZ ? r : undefined;
}
