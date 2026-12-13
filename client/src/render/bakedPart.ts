import { BufferAttribute, Color, type BufferGeometry } from 'three';

/**
 * A shape in one colour with the attributes of the model files (baked colours, lamp flag, no
 * normals), ready to merge with others and draw with `createBakedColourMaterial`.
 */
export function part(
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
