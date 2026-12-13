import { BoxGeometry, BufferAttribute, Color, Group, Mesh, MeshStandardMaterial } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const NOTES = new Color(0x7e9a6a);
const BAND = new Color(0xe8e2c8);

/** Where the bundles of a pile lie (x, layer, z, turn): two side by side, one on top, a little askew. */
const LAYOUT: readonly (readonly [number, number, number, number])[] = [
  [-0.05, 0, 0, 0.05],
  [0.06, 0, 0.01, -0.12],
  [0, 1, 0.005, 0.3],
];

function coloured(geometry: BufferGeometry, color: Color): BufferGeometry {
  const n = geometry.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(colors, i * 3);
  return geometry.setAttribute('color', new BufferAttribute(colors, 3));
}

/** A whole pile as one shape: there are dozens in the banks, and each used to be six draw calls. */
const PILE = mergeGeometries(
  LAYOUT.flatMap(([x, layer, z, turn]) =>
    [
      coloured(new BoxGeometry(0.16, 0.035, 0.07), NOTES),
      coloured(new BoxGeometry(0.03, 0.037, 0.072), BAND),
    ].map((g) => g.rotateY(turn).translate(x, 0.0175 + layer * 0.035, z)),
  ),
);
const MATERIAL = new MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.8,
  emissive: NOTES,
  emissiveIntensity: 0.2,
});

/**
 * Loose office cash (12.1): a few banded bundles of notes lying on a desk.
 * Small and still, unlike a bag, so it reads as money left out rather than
 * loot. Origin is the bottom centre.
 */
export function createCashStack(): Group {
  const pile = new Group();
  pile.name = 'cash-stack';
  pile.add(new Mesh(PILE, MATERIAL));
  return pile;
}
