import {
  CanvasTexture,
  InstancedBufferAttribute,
  InstancedMesh,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  type Scene,
} from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, texture, uniform, uv, varying, vec2 } from 'three/tsl';
import { obeyBlackout } from '../../render/blackout';
import { SHOP_NAMES, type Shopfront } from './planStreet';

const COLUMNS = 4;
const ROWS = Math.ceil(SHOP_NAMES.length / COLUMNS);
const CELL = { width: 256, height: 64 } as const;
const SIGN = { width: 3.2, height: 0.8, above: 3.35, out: 0.12 } as const;

/** Every name once, on one picture. */
function atlas(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = COLUMNS * CELL.width;
  canvas.height = ROWS * CELL.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (g) {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    SHOP_NAMES.forEach((name, i) => {
      const x = (i % COLUMNS) * CELL.width;
      const y = Math.floor(i / COLUMNS) * CELL.height;
      g.fillStyle = '#16191d';
      g.fillRect(x, y, CELL.width, CELL.height);
      g.fillStyle = '#f4ead2';
      g.fillRect(x + 4, y + 4, CELL.width - 8, 2);
      g.fillRect(x + 4, y + CELL.height - 6, CELL.width - 8, 2);
      g.font = '700 38px "Oswald", "Arial Narrow", sans-serif';
      g.fillText(name, x + CELL.width / 2, y + CELL.height / 2 + 2, CELL.width - 24);
    });
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** The signs over the shops, lit at night: one draw call for all of them. */
export class ShopSigns {
  readonly mesh: InstancedMesh;
  private readonly material: MeshStandardNodeMaterial;
  private readonly shine = uniform(0);
  private readonly cell: InstancedBufferAttribute;
  private readonly dummy = new Object3D();

  constructor(scene: Scene, capacity: number) {
    const map = atlas();
    this.material = new MeshStandardNodeMaterial({ roughness: 0.6 });
    if (map) {
      const at = uv().add(attribute<'vec2'>('aCell', 'vec2')).div(vec2(COLUMNS, ROWS));
      const letters = texture(map, varying(at)).rgb;
      this.material.colorNode = letters;
      // Missing from the types of this material only.
      (this.material as unknown as { emissiveNode: Node }).emissiveNode = letters.mul(this.shine);
    }
    obeyBlackout(this.material);
    const geometry = new PlaneGeometry(SIGN.width, SIGN.height);
    this.cell = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    geometry.setAttribute('aCell', this.cell);
    this.mesh = new InstancedMesh(geometry, this.material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.setNight(0);
  }

  setNight(night: number): void {
    this.shine.value = 0.08 + 0.9 * night;
  }

  place(shops: readonly Shopfront[]): void {
    shops.forEach((s, i) => {
      this.dummy.position.set(
        s.x + Math.sin(s.turn) * SIGN.out,
        SIGN.above,
        s.z + Math.cos(s.turn) * SIGN.out,
      );
      this.dummy.rotation.set(0, s.turn, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      // Textures count rows from the bottom.
      this.cell.setXY(i, s.name % COLUMNS, ROWS - 1 - Math.floor(s.name / COLUMNS));
    });
    this.mesh.count = shops.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.cell.needsUpdate = true;
  }
}
