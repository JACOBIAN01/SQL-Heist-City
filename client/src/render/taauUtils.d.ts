/** three.js ships these helpers of its upscaler without types. */
declare module 'three/examples/jsm/tsl/utils/TAAUtils.js' {
  import type { Camera, Node, TextureNode } from 'three/webgpu';

  export function clipAABB(
    current: Node<'vec4'>,
    history: Node<'vec4'>,
    least: Node<'vec4'>,
    most: Node<'vec4'>,
  ): Node<'vec4'>;
  export function flickerReduction(
    current: Node<'vec4'>,
    history: Node<'vec4'>,
    currentWeight: Node<'float'>,
  ): Node<'vec4'>;
  export function samplePreviousDepth(
    depth: TextureNode,
    uv: Node<'vec2'>,
    projectionInverse: Node<'mat4'>,
    world: Node<'mat4'>,
    worldInverseNow: Node<'mat4'>,
    nearFar: Node<'vec2'>,
    camera: Camera,
  ): Node<'float'>;
}
