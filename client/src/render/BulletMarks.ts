import {
  CircleGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';

const FORWARD = new Vector3(0, 0, 1);
/** Off the surface (m), so the mark does not fight with it. */
const LIFT = 0.012;

/**
 * Holes in walls and roads.
 * Pattern: Object Pool — Why: one draw call for all of them; the oldest is moved to the newest hit.
 */
export class BulletMarks {
  readonly mesh: InstancedMesh;
  private next = 0;
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly size = new Vector3();
  private readonly normal = new Vector3();
  private readonly matrix = new Matrix4();

  constructor(
    scene: Scene,
    private readonly capacity = 160,
  ) {
    this.mesh = new InstancedMesh(
      new CircleGeometry(0.045, 7),
      new MeshBasicMaterial({
        color: 0x17130f,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      capacity,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  add(x: number, y: number, z: number, nx: number, ny: number, nz: number, size = 1): void {
    this.normal.set(nx, ny, nz);
    this.at.set(x, y, z).addScaledVector(this.normal, LIFT);
    this.turn.setFromUnitVectors(FORWARD, this.normal);
    this.mesh.setMatrixAt(
      this.next,
      this.matrix.compose(this.at, this.turn, this.size.setScalar(size)),
    );
    this.mesh.instanceMatrix.needsUpdate = true;
    this.next = (this.next + 1) % this.capacity;
    this.mesh.count = Math.min(
      this.capacity,
      Math.max(this.mesh.count, this.next || this.capacity),
    );
  }
}
