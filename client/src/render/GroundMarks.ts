import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
  type Scene,
} from 'three';

/** Just over the road, so the marks do not fight with it. */
const HEIGHT = 0.025;
/** A wheel that jumped further than this (m) between two frames starts a new mark. */
const MAX_STEP = 2.5;
const MIN_STEP = 0.12;

/**
 * Black tyre marks on the road: short strips, the oldest rubbed out to make room for new ones.
 * Pattern: Object Pool — Why: one mesh and one draw call for every mark in the street, for ever.
 */
export class GroundMarks {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly at: Float32Array;
  private next = 0;
  private changed = false;
  private readonly wheels = new Map<string, { x: number; z: number }>();

  constructor(
    scene: Scene,
    private readonly capacity = 600,
  ) {
    this.at = new Float32Array(capacity * 12);
    const index = new Uint16Array(capacity * 6);
    for (let i = 0; i < capacity; i++)
      index.set(
        [0, 1, 2, 2, 1, 3].map((v) => v + i * 4),
        i * 6,
      );
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.at, 3).setUsage(DynamicDrawUsage));
    geometry.setIndex(new BufferAttribute(index, 1));
    this.mesh = new Mesh(
      geometry,
      new MeshBasicMaterial({
        color: 0x0a0a0a,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        side: 2,
      }),
    );
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  /** A wheel is sliding over (x, z): draws from where it last was. */
  drag(wheel: string, x: number, z: number, width = 0.2): void {
    const from = this.wheels.get(wheel);
    if (!from) {
      this.wheels.set(wheel, { x, z });
      return;
    }
    const dx = x - from.x;
    const dz = z - from.z;
    const d = Math.hypot(dx, dz);
    if (d < MIN_STEP) return;
    if (d <= MAX_STEP) {
      const nx = (-dz / d) * (width / 2);
      const nz = (dx / d) * (width / 2);
      this.at.set(
        [
          from.x + nx,
          HEIGHT,
          from.z + nz,
          from.x - nx,
          HEIGHT,
          from.z - nz,
          x + nx,
          HEIGHT,
          z + nz,
          x - nx,
          HEIGHT,
          z - nz,
        ],
        this.next * 12,
      );
      this.next = (this.next + 1) % this.capacity;
      this.changed = true;
    }
    from.x = x;
    from.z = z;
  }

  /** The wheel grips again: its next slide starts a new mark. */
  lift(wheel: string): void {
    this.wheels.delete(wheel);
  }

  update(): void {
    if (!this.changed) return;
    this.changed = false;
    (this.mesh.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }
}
