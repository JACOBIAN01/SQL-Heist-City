import type { BufferGeometry, Object3D } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

interface Named {
  name: string;
}

/** The parts of Three.js's shader writer used here; it has no types of its own for them. */
export interface ShaderWriter {
  getUniformBufferLimit(): number;
  getUniformFromNode(node: Named, type: string, stage: string, name?: string | null): Named;
  readonly globalCache?: unknown;
  /** `uniformGPU` is what was made for the node: for a buffer, the buffer itself. */
  getDataFromNode(node: Named, stage: string, cache?: unknown): { uniformGPU?: unknown };
}

interface Mesh {
  readonly isSkinnedMesh?: boolean;
  readonly isInstancedMesh?: boolean;
  readonly geometry?: BufferGeometry;
  readonly instanceColor?: unknown;
}

/** Every graphics chip can read this many separate buffers per mesh, and many no more. */
const MOST_BUFFERS = 8;

/** Whether instance attributes (this frame's places, the last frame's and the colours) do not fit. */
function crowded({ isInstancedMesh, geometry, instanceColor }: Mesh): boolean {
  if (!isInstancedMesh || !geometry) return false;
  return Object.keys(geometry.attributes).length + (instanceColor ? 3 : 2) > MOST_BUFFERS;
}

/**
 * Makes meshes of a kind use one compiled shader (Phase 53). Three.js writes the number and the
 * length of a mesh's bone or instance buffer into the shader's text, so every body part of every
 * player and every group of props would compile a copy nobody else can use: a hitch for each
 * player who joins.
 *  - Bones stay in a buffer, under a name that says only which of the shader's buffers it is.
 *  - Instances become attributes, which have no length in the text, where the mesh has room for them.
 * Pattern: Decorator — Why: the writer's own class differs per browser and is not ours to change.
 */
export function shareNames(writer: ShaderWriter, object: Object3D | null): ShaderWriter {
  const inThisShader = new Map<string, Named>();
  const write = writer.getUniformFromNode.bind(writer);
  const mesh = object as Mesh | null;
  if (mesh && !crowded(mesh)) {
    writer.getUniformBufferLimit = () => (mesh.isSkinnedMesh ? Infinity : 0);
  }
  writer.getUniformFromNode = (node, type, stage, name) => {
    const uniform = write(node, type, stage, name);
    if (type !== 'buffer') return uniform;
    let shared = node.name;
    for (let i = 0; !shared.startsWith(PREFIX) || (inThisShader.get(shared) ?? node) !== node; i++)
      shared = `${PREFIX}${i}`;
    inThisShader.set(shared, node);
    node.name = shared;
    uniform.name = `${shared}_data`;
    // WebGL finds the buffer in the shader by this name; under another, the mesh is not drawn.
    const made = writer.getDataFromNode(node, stage, writer.globalCache).uniformGPU;
    if (made && typeof made === 'object' && 'name' in made) made.name = shared;
    return uniform;
  };
  return writer;
}
const PREFIX = 'MeshBuffer_';

/** Everything this renderer compiles from now on is shared. */
export function shareShaders(renderer: WebGPURenderer): void {
  const backend = renderer.backend as unknown as {
    createNodeBuilder(object: Object3D | null, renderer: unknown): ShaderWriter;
  };
  const create = backend.createNodeBuilder.bind(backend);
  backend.createNodeBuilder = (object, r) => shareNames(create(object, r), object);
}
