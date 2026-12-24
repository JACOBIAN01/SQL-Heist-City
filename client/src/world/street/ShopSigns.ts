import {
  BoxGeometry,
  CanvasTexture,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  NoColorSpace,
  Object3D,
  type Scene,
} from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  attribute,
  mix,
  normalGeometry,
  texture,
  time,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import { obeyBlackout } from '../../render/blackout';
import { SHOP_NAMES, type Shopfront } from './planStreet';

/** Words on signs that are no shop's name. */
const MORE_WORDS = ['OPEN'] as const;
const WORDS: readonly string[] = [...SHOP_NAMES, ...MORE_WORDS];
const COLUMNS = 4;
const ROWS = Math.ceil(WORDS.length / COLUMNS);
const CELL = { width: 512, height: 128 } as const;
const SIGN = { width: 3.4, height: 0.85, thick: 0.14, above: 3.4, out: 0.16 } as const;
/** The sign that sticks out over the pavement: the same board, on its end. */
const BLADE = { above: 5.4, out: 0.62, size: 0.8 } as const;

/** Neon comes in few colours: each gas and coating has its own. */
const NEON = [0xff3b30, 0xff8a2a, 0x36e0ff, 0x5a7dff, 0xff4fc3, 0x57ff8f, 0xffd45a].map(
  (c) => new Color(c),
);

/** The colour a shop's sign has. */
export const neonOf = (shop: Shopfront): Color => NEON[(shop.name * 5 + 2) % NEON.length] as Color;

/** A number from 0 to 1 that is a shop's own. */
export const chanceOf = (shop: Shopfront, salt: number): number => {
  const s = Math.sin(shop.x * 12.9898 + shop.z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * Every word once, on one picture that holds shapes instead of colours: red is the glass tube,
 * green its glow on the board, blue solid letters.
 */
function atlas(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = COLUMNS * CELL.width;
  canvas.height = ROWS * CELL.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (g) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.globalCompositeOperation = 'lighter';
    g.font = '600 82px "Oswald", "Arial Narrow", sans-serif';
    WORDS.forEach((word, i) => {
      const left = (i % COLUMNS) * CELL.width;
      const top = Math.floor(i / COLUMNS) * CELL.height;
      const x = left + CELL.width / 2;
      const y = top + CELL.height / 2 + 5;
      const widest = CELL.width - 84;
      const frame = [left + 14, top + 12, CELL.width - 28, CELL.height - 24, 18] as const;
      g.save();
      g.beginPath();
      g.rect(left, top, CELL.width, CELL.height);
      g.clip();
      g.shadowColor = g.strokeStyle = '#0f0';
      g.shadowBlur = 22;
      g.lineWidth = 7;
      g.strokeText(word, x, y, widest);
      g.beginPath();
      g.roundRect(...frame);
      g.stroke();
      g.shadowBlur = 0;
      g.strokeStyle = '#f00';
      g.lineWidth = 4.5;
      g.strokeText(word, x, y, widest);
      g.lineWidth = 3;
      g.beginPath();
      g.roundRect(...frame);
      g.stroke();
      g.fillStyle = '#00f';
      g.fillText(word, x, y, widest);
      g.restore();
    });
  }
  const picture = new CanvasTexture(canvas);
  picture.colorSpace = NoColorSpace;
  picture.anisotropy = 8;
  return picture;
}

let shared: CanvasTexture | undefined;
const words = (): CanvasTexture => (shared ??= atlas());

/** The shapes of a word (see atlas), at a place on its board (0 to 1). */
export const wordAt = (word: Node<'vec2'>, on: Node<'vec2'>): Node<'vec3'> =>
  texture(words(), on.add(word).div(vec2(COLUMNS, ROWS))).rgb;

/** Where a word is in the picture. Textures count rows from the bottom. */
export const wordCell = (word: string | number): [number, number] => {
  const i = typeof word === 'number' ? word : WORDS.indexOf(word);
  return [i % COLUMNS, ROWS - 1 - Math.floor(i / COLUMNS)];
};

/** A flat box: its word is on the front and the back, the rim is plain board. */
function board(): BoxGeometry {
  const g = new BoxGeometry(SIGN.width, SIGN.height, SIGN.thick);
  const facing = g.getAttribute('normal');
  const at = g.getAttribute('uv');
  for (let i = 0; i < at.count; i++) if (facing.getZ(i) === 0) at.setXY(i, 0.004, 0.02);
  return g;
}

/**
 * The signs of the shops: neon tubes on a dark board or a lit panel with dark letters, over the
 * door, and on some houses a second one sticking out over the pavement. One draw call for all.
 */
export class ShopSigns {
  readonly mesh: InstancedMesh;
  private readonly shine = uniform(0);
  /** Which word (x, y), a number of its own, and 1 for a lit panel. */
  private readonly what: InstancedBufferAttribute;
  private readonly tint: InstancedBufferAttribute;
  private readonly dummy = new Object3D();

  constructor(scene: Scene, shops: number) {
    const capacity = shops * 2;
    const geometry = board();
    this.what = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.tint = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    geometry.setAttribute('aSign', this.what);
    geometry.setAttribute('aTint', this.tint);
    this.mesh = new InstancedMesh(geometry, this.material(), capacity);
    this.mesh.name = 'shop-signs';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.setNight(0);
  }

  private material(): MeshStandardNodeMaterial {
    const material = new MeshStandardNodeMaterial({ name: 'sign', roughness: 0.45 });
    const what = varying(attribute<'vec4'>('aSign', 'vec4'));
    const tint = varying(attribute<'vec3'>('aTint', 'vec3'));
    const word = wordAt(what.xy, uv()).toVar();
    const panel = what.w;
    const flat = normalGeometry.z.abs();
    // Old tubes buzz: one sign in twelve drops out for a moment now and then.
    const beat = time.mul(9).add(what.z.mul(100)).floor().mul(12.9898).sin().mul(43758.5).fract();
    const steady = what.z.greaterThan(0.08).select(1, beat.greaterThan(0.24).select(1, 0.25));
    const metal = vec3(0.035, 0.04, 0.048);
    const face = mix(tint.mul(0.25).add(0.62), vec3(0.05), word.b);
    material.colorNode = mix(metal.add(tint.mul(word.r).mul(0.6)), face, panel.mul(flat));
    const tube = mix(tint, vec3(1), 0.25).mul(word.r).mul(1.9);
    const halo = tint.mul(word.g).mul(0.16);
    const backlit = face.mul(0.42);
    (material as unknown as { emissiveNode: Node }).emissiveNode = mix(
      tube.add(halo),
      backlit.mul(flat),
      panel,
    )
      .mul(steady)
      .mul(this.shine);
    return obeyBlackout(material);
  }

  setNight(night: number): void {
    // Neon burns by day too; the sun is just stronger.
    this.shine.value = 0.3 + 0.7 * night;
  }

  place(shops: readonly Shopfront[]): void {
    let n = 0;
    const put = (shop: Shopfront) => {
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(n, this.dummy.matrix);
      this.what.setXYZW(
        n,
        ...wordCell(shop.name),
        chanceOf(shop, n % 2),
        chanceOf(shop, 3) > 0.62 ? 1 : 0,
      );
      neonOf(shop).toArray(this.tint.array, n * 3);
      n++;
    };
    for (const s of shops) {
      const nx = Math.sin(s.turn);
      const nz = Math.cos(s.turn);
      this.dummy.position.set(s.x + nx * SIGN.out, SIGN.above, s.z + nz * SIGN.out);
      this.dummy.rotation.set(0, s.turn, 0);
      this.dummy.scale.setScalar(1);
      put(s);
      if (chanceOf(s, 5) > 0.45) continue;
      const side = chanceOf(s, 6) > 0.5 ? 1 : -1;
      const along = side * (s.width / 2 - 0.3);
      this.dummy.position.set(
        s.x + nx * BLADE.out + nz * along,
        BLADE.above,
        s.z + nz * BLADE.out - nx * along,
      );
      this.dummy.rotation.set(0, s.turn + Math.PI / 2, Math.PI / 2, 'YXZ');
      this.dummy.scale.setScalar(BLADE.size);
      put(s);
    }
    this.mesh.count = n;
    for (const a of [this.mesh.instanceMatrix, this.what, this.tint]) a.needsUpdate = true;
  }
}
