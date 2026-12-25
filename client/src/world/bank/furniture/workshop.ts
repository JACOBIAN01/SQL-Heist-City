import {
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  SphereGeometry,
  type Material,
  type Object3D,
} from 'three';
import { frame, type Profile, type WallPiece } from '../joinery';
import { SurfaceBatch } from '../SurfaceBatch';
import { block, inMetres, turned, type Outline } from '../metalwork';

/** Every geometry of a storey is merged by material, so all of them need an index. */
function indexed(g: BufferGeometry): BufferGeometry {
  if (!g.index) g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
  return g;
}

/** Puts pieces of furniture together, part by part, in metres from the middle of their foot. */
export class Workshop {
  readonly group = new Group();

  put(geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0): Mesh {
    const mesh = new Mesh(indexed(geometry), material);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  add(what: Object3D, x = 0, y = 0, z = 0): void {
    what.position.set(x, y, z);
    this.group.add(what);
  }

  /** A box, given by its middle and its foot. */
  box(material: Material, w: number, h: number, d: number, x = 0, foot = 0, z = 0): Mesh {
    return this.put(block(w, h, d), material, x, foot + h / 2, z);
  }

  /** Something turned on a lathe, standing up: its outline goes by radius and height. */
  turned(material: Material, outline: Outline, x = 0, foot = 0, z = 0, sides = 32): Mesh {
    return this.put(turned(outline, sides).rotateX(-Math.PI / 2), material, x, foot, z);
  }

  rod(material: Material, radius: number, length: number, x = 0, y = 0, z = 0, sides = 12): Mesh {
    return this.put(
      inMetres(new CylinderGeometry(radius, radius, length, sides)),
      material,
      x,
      y,
      z,
    );
  }

  ball(material: Material, radius: number, x = 0, y = 0, z = 0): Mesh {
    return this.put(new SphereGeometry(radius, 16, 10), material, x, y, z);
  }

  /** Mouldings round fields on an upright face at `out` m from the middle; `side` −1 looks to −z. */
  panels(
    material: Material,
    fields: readonly WallPiece[],
    out: number,
    profile: Profile,
    side: 1 | -1 = 1,
  ): void {
    const batch = new SurfaceBatch();
    for (const f of fields) frame(batch, { alongX: true, fixed: out * side, side }, f, profile);
    this.put(batch.geometry(), material);
  }
}

/** A round column with `flutes` hollows up its shaft. */
export function fluted(foot: number, top: number, high: number, flutes: number): BufferGeometry {
  const steps = flutes * 6;
  const rows = 6;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    // It swells a little on its way up, as columns have for two thousand years.
    const r = foot + (top - foot) * t + Math.sin(t * Math.PI) * foot * 0.02;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const hollow = Math.abs(Math.sin((i / 6) * Math.PI)) ** 0.8;
      const own = r * (1 - 0.06 * hollow);
      position.push(Math.cos(a) * own, t * high, Math.sin(a) * own);
      uv.push((i / steps) * 1.6, t * high);
    }
  }
  const wide = steps + 1;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < steps; i++) {
      const a = j * wide + i;
      index.push(a, a + wide, a + 1, a + 1, a + wide, a + wide + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
