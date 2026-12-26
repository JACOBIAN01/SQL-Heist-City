import { Object3D, Texture } from 'three';
import { NodeUpdateType, type NodeFrame } from 'three/webgpu';
import { ivec2 } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { ownPicture } from './ownPicture';

describe('ownPicture', () => {
  const carrying = (picture?: Texture) => {
    const o = new Object3D();
    if (picture) o.userData.skin = picture;
    return o;
  };

  it('shows each thing with the picture it carries', () => {
    const [first, red, blue] = [new Texture(), new Texture(), new Texture()];
    const node = ownPicture('skin', first);
    const draw = (object: Object3D) => {
      node.update({ object } as unknown as NodeFrame);
      return node.value;
    };
    // Asked anew for every thing that is drawn, not once a frame.
    expect(node.updateType).toBe(NodeUpdateType.OBJECT);
    expect(draw(carrying(red))).toBe(red);
    expect(draw(carrying(blue))).toBe(blue);
  });

  it('also where only a part of it is read', () => {
    const [first, red] = [new Texture(), new Texture()];
    const node = ownPicture('skin', first);
    const read = node.level(0 as never);
    read.update({ object: carrying(red) } as unknown as NodeFrame);
    expect(read.value).toBe(red);
  });

  it('is never turned: a body reads its bones 48 times a point, each with a matrix otherwise', () => {
    const node = ownPicture('skin', new Texture());
    const matrixOf = (n: unknown) => (n as { updateMatrix: boolean }).updateMatrix;
    expect(matrixOf(node)).toBe(false);
    expect(matrixOf(node.load(ivec2(1, 2)))).toBe(false);
  });
});
