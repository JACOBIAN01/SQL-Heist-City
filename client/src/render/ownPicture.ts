import type { Object3D, Texture } from 'three';
import { NodeUpdateType, TextureNode, type Node, type NodeFrame } from 'three/webgpu';

/** The little of three.js's frame that is used here. */
interface Drawing {
  readonly object?: Object3D | null;
}

/**
 * A picture kept in `userData[name]` of whichever thing is being drawn.
 * Why: a material that names its pictures itself is written out as a shader once per body, and each
 * writing holds up the game for some 50 ms. With this, forty bodies share one.
 */
class OwnPictureNode extends TextureNode {
  /** Only the first of them has it; `load()` and the like make copies that go by it. */
  ownName: string | undefined;

  // Three.js sets this to "never" for pictures whose place on the surface does not change.
  // @ts-expect-error a plain field in the types
  override get updateType(): NodeUpdateType {
    return NodeUpdateType.OBJECT;
  }
  override set updateType(_: NodeUpdateType) {}

  // Three.js turns this on for every copy made without a place on the surface, and `load()` makes one
  // per read: a matrix sent and multiplied for each bone of each point. These are never turned.
  setUpdateMatrix(): this {
    return this;
  }

  override update(frame: NodeFrame): boolean | undefined {
    const { object } = frame as Drawing;
    const base = this.getBase() as unknown as OwnPictureNode;
    const own = base.ownName === undefined ? undefined : object?.userData[base.ownName];
    if (own) base.value = own as Texture;
    return super.update(frame);
  }
}

/** `like` is one of the pictures: all of them have to be of the same sort. */
export function ownPicture(
  name: string,
  like: Texture,
  at: Node<'vec2'> | null = null,
): TextureNode<'vec4'> {
  const node = new OwnPictureNode(like, at as never) as unknown as TextureNode<'vec4'>;
  (node as unknown as OwnPictureNode).ownName = name;
  return node;
}
