import { Color, type MeshStandardMaterial } from 'three';
import { MeshStandardNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import { normalLocal, positionLocal, positionPrevious, uniform } from 'three/tsl';

/**
 * Where a vertex is before its bones and its instance place it. A material's own `positionNode`
 * comes after both, which is too late for a crowd read from a texture or wool over a skull.
 */
interface Shape {
  shapePositionNode: Node<'vec3'> | null;
  shapeNormalNode: Node<'vec3'> | null;
  /** Where it was a frame ago, when the shape itself says where it stands (a crowd). */
  shapeBeforeNode: Node<'vec3'> | null;
}

function reshape(
  { shapePositionNode, shapeNormalNode, shapeBeforeNode }: Shape,
  builder: NodeBuilder,
): void {
  if (shapePositionNode) {
    positionLocal.assign(shapePositionNode);
    // Where it was a frame ago, for the upscaler: close enough, as only the place moves fast.
    if ((builder as unknown as { needsPreviousData(): boolean }).needsPreviousData())
      positionPrevious.assign(shapeBeforeNode ?? shapePositionNode);
  }
  if (shapeNormalNode) normalLocal.assign(shapeNormalNode);
}

/** The standard material, with a {@link Shape}. The names end in "Node" so that three.js counts them in the program key. */
export class ShapedStandardMaterial extends MeshStandardNodeMaterial implements Shape {
  shapePositionNode: Node<'vec3'> | null = null;
  shapeNormalNode: Node<'vec3'> | null = null;
  shapeBeforeNode: Node<'vec3'> | null = null;

  /** A copy of a plain material (from a model file), ready to be given nodes. */
  static from(plain: MeshStandardMaterial | MeshStandardNodeMaterial): ShapedStandardMaterial {
    const m = new ShapedStandardMaterial();
    m.copy(plain as unknown as MeshStandardNodeMaterial);
    m.alphaTest = plain.alphaTest; // an accessor, which copy() leaves out
    // Why: copy() sends this through JSON, and vectors in it come out as plain objects. The shader of
    // the bank's surfaces reads its numbers from here, and three.js then cannot tell their type.
    m.userData = { ...plain.userData };
    return m;
  }

  override setupPosition(builder: NodeBuilder): Node<'vec3'> {
    reshape(this, builder);
    return super.setupPosition(builder) as Node<'vec3'>;
  }
}

/**
 * A colour kept in `userData[name]` of whichever material is being drawn: nodes that use it can be
 * shared by everybody who wears something, and are compiled once. In the shadow pass the material is
 * the shadow's own, which wears nothing.
 */
export function wornColour(name: string): Node<'vec3'> {
  return uniform(new Color()).onObjectUpdate(
    ({ material }) => (material as { userData: Record<string, Color> } | null)?.userData[name],
  ) as unknown as Node<'vec3'>;
}
