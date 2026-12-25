import {
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { FurniturePieceId } from '@heist/shared';

/** The scanned pieces in furnishings.glb (tools/city/build-furnishings.mjs). */
export const SCANS = [
  'sofa',
  'sofaLarge',
  'chair',
  'plantTall',
  'plantLow',
  'clock',
  'tallClock',
  'camera',
  'binder',
  'pens',
  'paintingWide',
  'paintingTall',
  'photograph',
  'oval',
] as const;
export type Scan = (typeof SCANS)[number];

/** Which scan stands for a piece of a layout, and how much larger or smaller it is made. */
export const SCANNED: Partial<Readonly<Record<FurniturePieceId, { scan: Scan; size: number }>>> = {
  Chair_2: { scan: 'chair', size: 0.96 },
  Chair_3: { scan: 'chair', size: 1 },
  Couch_Medium1: { scan: 'sofa', size: 1.25 },
  Couch_Large1: { scan: 'sofaLarge', size: 1 },
  Houseplant_8: { scan: 'plantTall', size: 0.68 },
  Houseplant_6: { scan: 'plantLow', size: 0.72 },
};

/** One material's share of a scan. */
interface Part {
  readonly geometry: BufferGeometry;
  readonly material: Material;
}
export type Furnishings = Readonly<Record<Scan, readonly Part[]>>;

/** Sorts a loaded scene into its scans. Exported for tests. */
export function furnishingsFrom(scene: Object3D): Furnishings {
  scene.updateMatrixWorld(true);
  const out = {} as Record<Scan, Part[]>;
  for (const name of SCANS) {
    const parts: Part[] = [];
    scene.getObjectByName(name)?.traverse((o) => {
      if (o instanceof Mesh) parts.push({ geometry: inPlace(o), material: o.material as Material });
    });
    if (!parts.length) throw new Error(`furnishings: no ${name}`);
    out[name] = parts;
  }
  return out;
}

/** The file keeps numbers small, with their scale on the node: here they become plain metres. */
function inPlace({ geometry, matrixWorld }: Mesh): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    const a = attr as BufferAttribute;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++)
      for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new BufferAttribute(out, a.itemSize));
  }
  if (geometry.index) g.setIndex(geometry.index.clone());
  g.applyMatrix4(matrixWorld);
  return g;
}

/** Downloads them (4 MB), once the match has begun. */
export async function loadFurnishings(baseUrl = '/interior/'): Promise<Furnishings> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  return furnishingsFrom((await loader.loadAsync(`${baseUrl}furnishings.glb`)).scene);
}

/** Collects where scans stand, and draws each of them as often as it is there. */
export class ScanSet {
  private readonly at = new Map<Scan, Matrix4[]>();

  add(scan: Scan, x: number, y: number, z: number, yaw: number, size = 1, tilt = 0): void {
    const turn = new Quaternion().setFromAxisAngle(UP, yaw);
    if (tilt) turn.multiply(new Quaternion().setFromAxisAngle(RIGHT, tilt));
    const m = new Matrix4().compose(new Vector3(x, y, z), turn, new Vector3(size, size, size));
    const list = this.at.get(scan);
    if (list) list.push(m);
    else this.at.set(scan, [m]);
  }

  build(from: Furnishings): Group {
    const group = new Group();
    for (const [scan, places] of this.at)
      for (const { geometry, material } of from[scan]) {
        const mesh = new InstancedMesh(geometry, material, places.length);
        places.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.computeBoundingSphere();
        mesh.receiveShadow = true;
        mesh.name = scan;
        group.add(mesh);
      }
    return group;
  }
}
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
