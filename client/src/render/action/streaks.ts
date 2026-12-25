import {
  AdditiveBlending,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  PlaneGeometry,
} from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { cameraPosition, positionGeometry, smoothstep, varying } from 'three/tsl';
import { noMotion } from '../noMotion';

/** Numbers per streak: two times four, whatever they stand for. */
export const STREAK_STRIDE = 8;

/** What a streak is, told in the numbers `aA` and `aB` of one. */
export interface Streak {
  readonly tail: Node<'vec3'>;
  readonly head: Node<'vec3'>;
  /** Half its width (m), never drawn thinner than about a dot. */
  readonly thick: Node<'float'>;
  readonly colour: Node<'vec3'>;
  readonly alpha: Node<'float'>;
}

/** Bright lines with soft ends that face you, all in one draw call: sparks, bullets. */
export function streakMesh(
  name: string,
  capacity: number,
  streak: () => Streak,
): {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
  own: InstancedInterleavedBuffer;
} {
  const own = new InstancedInterleavedBuffer(
    new Float32Array(capacity * STREAK_STRIDE),
    STREAK_STRIDE,
  );
  own.setUsage(DynamicDrawUsage);
  const square = new PlaneGeometry(2, 2);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(square.index);
  geometry.setAttribute('position', square.getAttribute('position'));
  geometry.setAttribute('aA', new InterleavedBufferAttribute(own, 4, 0));
  geometry.setAttribute('aB', new InterleavedBufferAttribute(own, 4, 4));
  geometry.instanceCount = 0;
  const m = new MeshBasicNodeMaterial({
    name,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: AdditiveBlending,
    side: 2,
  });
  m.mrtNode = noMotion();
  const { tail, head, thick, colour, alpha } = streak();
  const middle = tail.add(head).mul(0.5).toVar();
  const half = head.sub(tail).mul(0.5).toVar();
  const long = half.length().max(1e-4).toVar();
  const along = half.div(long).toVar();
  const away = middle.sub(cameraPosition).toVar();
  const wide = thick.max(away.length().mul(0.0011)).toVar();
  const across = along.cross(away.normalize()).normalize();
  m.positionNode = middle
    .add(across.mul(positionGeometry.x.mul(wide)))
    .add(along.mul(positionGeometry.y.mul(long.max(wide))));
  const flat = varying(positionGeometry.xy);
  m.colorNode = varying(colour);
  m.opacityNode = smoothstep(0.1, 1, flat.x.abs())
    .oneMinus()
    .mul(smoothstep(0.4, 1, flat.y.abs()).oneMinus())
    .mul(varying(alpha));
  const mesh = new Mesh(geometry, m);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  mesh.visible = false;
  return { mesh, own };
}

/** Sends the first `live` streaks to the graphics chip. */
export function sendStreaks({ mesh, own }: ReturnType<typeof streakMesh>, live: number): void {
  mesh.visible = live > 0;
  mesh.geometry.instanceCount = live;
  if (live === 0) return;
  own.clearUpdateRanges();
  own.addUpdateRange(0, live * STREAK_STRIDE);
  own.needsUpdate = true;
}
