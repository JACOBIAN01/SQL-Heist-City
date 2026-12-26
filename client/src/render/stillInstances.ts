import {
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  Sphere,
  type BufferGeometry,
  type Material,
  type Matrix4,
  type MeshStandardMaterial,
} from 'three';
import type { MeshStandardNodeMaterial, Node } from 'three/webgpu';
import { attribute, vec3, vec4 } from 'three/tsl';
import { ShapedStandardMaterial } from './shapedMaterials';

/** The rows of the matrix that puts one of them in its place. */
const ROWS = ['placeX', 'placeY', 'placeZ'] as const;

const by = (v: Node<'vec4'>): Node<'vec3'> => {
  const [x, y, z] = ROWS.map((name) => attribute<'vec4'>(name, 'vec4').dot(v)) as [
    Node<'float'>,
    Node<'float'>,
    Node<'float'>,
  ];
  return vec3(x, y, z);
};
/** Kept, not made anew: three.js takes materials with the same nodes for the same shader. */
const POSITION = by(vec4(attribute<'vec3'>('position', 'vec3'), 1));
const NORMAL = by(vec4(attribute<'vec3'>('normal', 'vec3'), 0)).normalize();

const placedMaterials = new WeakMap<Material, ShapedStandardMaterial>();
const shadedMaterials = new WeakMap<Material, ShapedStandardMaterial>();

function placed(
  plain: MeshStandardMaterial | MeshStandardNodeMaterial,
  shaded: boolean,
): ShapedStandardMaterial {
  const made = shaded ? shadedMaterials : placedMaterials;
  let m = made.get(plain);
  if (!m) {
    m = ShapedStandardMaterial.from(plain);
    m.shapePositionNode = POSITION;
    m.shapeNormalNode = NORMAL;
    if (shaded) m.vertexColors = true;
    made.set(plain, m);
  }
  return m;
}

/**
 * One thing drawn in many places, none of which ever changes.
 * Why not three.js's InstancedMesh: it writes a shader of its own for every single mesh, some
 * 50 ms each, and a bank has one mesh per kind of chair and storey. All of these share one.
 */
export function stillInstances(
  shape: BufferGeometry,
  material: MeshStandardMaterial | MeshStandardNodeMaterial,
  places: readonly Matrix4[],
  /** How light or dark each of them is (1: as the material says). */
  shades?: readonly number[],
): Mesh<InstancedBufferGeometry, ShapedStandardMaterial> {
  const geometry = new InstancedBufferGeometry();
  for (const [name, a] of Object.entries(shape.attributes)) geometry.setAttribute(name, a);
  geometry.setIndex(shape.index);
  geometry.instanceCount = places.length;
  const rows = new Float32Array(places.length * 12);
  if (!shape.boundingSphere) shape.computeBoundingSphere();
  const all = new Sphere().makeEmpty();
  const one = new Sphere();
  places.forEach(({ elements: e }, i) => {
    for (let row = 0; row < 3; row++)
      for (let column = 0; column < 4; column++)
        rows[i * 12 + row * 4 + column] = e[column * 4 + row] as number;
    all.union(one.copy(shape.boundingSphere as Sphere).applyMatrix4(places[i] as Matrix4));
  });
  const buffer = new InstancedInterleavedBuffer(rows, 12);
  ROWS.forEach((name, i) =>
    geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, i * 4)),
  );
  if (shades) {
    const grey = new Float32Array(shades.flatMap((s) => [s, s, s]));
    geometry.setAttribute('color', new InstancedBufferAttribute(grey, 3));
  }
  geometry.boundingSphere = all;
  return new Mesh(geometry, placed(material, shades !== undefined));
}
