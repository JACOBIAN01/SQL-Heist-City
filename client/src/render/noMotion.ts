import { mrt, output, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * For the `mrtNode` of what has no motion of its own (air, paint, water, light): the upscaler keeps
 * the motion of what lies behind it. `shown` is what such a material puts out, if not the usual.
 * Why the nameless output: without effects there is no motion to write, only the one picture, and
 * its texture has no name. A material that answers with `velocity` alone is then not drawn at all.
 */
export const noMotion = (shown: Node<'vec4'> = output) => mrt({ '': shown, velocity: vec4(0) });
