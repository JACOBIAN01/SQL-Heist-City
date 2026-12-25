import {
  BoxGeometry,
  ConeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type BufferGeometry,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SpikesMessage } from '@heist/shared';

type Strip = SpikesMessage['strips'][number];

/** Strips of spikes on the road (44.5). */
export class SpikeArt {
  private readonly root = new Group();
  private readonly material = new MeshStandardMaterial({ color: 0xd8b13a, roughness: 0.7 });
  private readonly shapes = new Map<number, BufferGeometry>();

  constructor(scene: Scene) {
    scene.add(this.root);
  }

  show(strips: readonly Strip[]): void {
    this.root.clear();
    for (const s of strips) {
      const mesh = new Mesh(this.shape(s.length), this.material);
      mesh.position.set(s.x, 0.02, s.z);
      mesh.rotation.y = s.yaw;
      this.root.add(mesh);
    }
  }

  get count(): number {
    return this.root.children.length;
  }

  private shape(length: number): BufferGeometry {
    const known = this.shapes.get(length);
    if (known) return known;
    const parts: BufferGeometry[] = [new BoxGeometry(length, 0.05, 0.7)];
    for (let x = -length / 2 + 0.2; x < length / 2; x += 0.4)
      for (const z of [-0.2, 0.2])
        parts.push(new ConeGeometry(0.06, 0.22, 4).translate(x, 0.13, z));
    const made = mergeGeometries(parts) as BufferGeometry;
    this.shapes.set(length, made);
    return made;
  }
}
