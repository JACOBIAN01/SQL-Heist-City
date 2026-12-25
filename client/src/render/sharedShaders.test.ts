import { BufferAttribute, BufferGeometry, InstancedMesh, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { shareNames, type ShaderWriter } from './sharedShaders';

/** Names buffers the way Three.js does: after the node's own number. */
function plainWriter(): ShaderWriter {
  const buffers = new Map<object, { name: string }>();
  return {
    getUniformBufferLimit: () => 65536,
    getUniformFromNode(node, type) {
      const { id } = node as { id?: number };
      if (type === 'buffer') buffers.set(node, { name: `NodeBuffer_${id}` });
      return { name: `buffer${id}` };
    },
    getDataFromNode: (node) => ({ uniformGPU: buffers.get(node) }),
  };
}
const bufferOf = (writer: ShaderWriter, n: { name: string }) =>
  (writer.getDataFromNode(n, 'vertex').uniformGPU as { name: string }).name;
const node = (id: number) => ({ id, name: '' });
const mesh = (props: object) => Object.assign(new Object3D(), props);

describe('shareNames', () => {
  it('names the bones of two players alike, so that they share a shader', () => {
    const [a, b] = [node(5139), node(6311)];
    const written = [a, b].map((n) => {
      const writer = shareNames(plainWriter(), mesh({ isSkinnedMesh: true }));
      const uniform = writer.getUniformFromNode(n, 'buffer', 'vertex');
      return [n.name, uniform.name, bufferOf(writer, n)];
    });
    expect(written[0]).toEqual(written[1]);
    expect(written[0]?.[2]).toBe(a.name); // WebGL finds the buffer by the name in the shader
  });

  it('keeps two buffers of one shader apart, and one buffer the same in both stages', () => {
    const writer = shareNames(plainWriter(), mesh({ isSkinnedMesh: true }));
    const [now, before] = [node(1), node(2)];
    writer.getUniformFromNode(now, 'buffer', 'vertex');
    writer.getUniformFromNode(before, 'buffer', 'vertex');
    const first = now.name;
    expect(before.name).not.toBe(first);
    writer.getUniformFromNode(now, 'buffer', 'fragment');
    expect(now.name).toBe(first);
  });

  it('renames a buffer whose name another one has in this shader', () => {
    const [a, b] = [node(1), node(2)];
    for (const n of [a, b])
      shareNames(plainWriter(), null).getUniformFromNode(n, 'buffer', 'vertex');
    expect(a.name).toBe(b.name);
    const both = shareNames(plainWriter(), null);
    both.getUniformFromNode(a, 'buffer', 'vertex');
    both.getUniformFromNode(b, 'buffer', 'vertex');
    expect(a.name).not.toBe(b.name);
  });

  it('leaves other uniforms alone, and sends instances as attributes', () => {
    const writer = shareNames(plainWriter(), mesh({ isInstancedMesh: true }));
    expect(writer.getUniformFromNode(node(7), 'vec3', 'vertex').name).toBe('buffer7');
    expect(writer.getUniformBufferLimit()).toBe(0);
    const bones = shareNames(plainWriter(), mesh({ isSkinnedMesh: true }));
    expect(bones.getUniformBufferLimit()).toBe(Infinity);
  });

  it('leaves the instances of a mesh with much data of its own in a buffer', () => {
    const geometry = new BufferGeometry();
    const group = () =>
      shareNames(plainWriter(), new InstancedMesh(geometry, undefined, 9)).getUniformBufferLimit();
    for (let i = 0; i < 6; i++)
      geometry.setAttribute(`a${i}`, new BufferAttribute(new Float32Array(3), 3));
    expect(group()).toBe(0); // 6 and the places of this frame and the last: 8
    geometry.setAttribute('a6', new BufferAttribute(new Float32Array(3), 3));
    expect(group()).toBe(65536);
  });
});
