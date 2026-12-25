import { BufferAttribute, BufferGeometry } from 'three';

export type Vec3 = readonly [x: number, y: number, z: number];
/** Red, green, blue, 0 … 1, as light. */
export type Tint = readonly [r: number, g: number, b: number];

/** What a piece of a building is made of. */
export interface Skin {
  /** A layer of the city's surfaces, or one of {@link SPECIAL}. */
  readonly layer: number;
  /** Metres one picture covers. */
  readonly tile: number;
  readonly tint: Tint;
}

/** Layers that are no picture. From `glass` on they are windows with a room behind them. */
export const SPECIAL = {
  /** Shines by itself at night, in the colour of its tint. */
  glow: 40,
  /** Dark glass with nothing behind it: the strips between the floors of a tower. */
  blind: 41,
  /** Clear glass, as in a house. */
  glass: 50,
  /** Mirror glass of a tower, in its colours. */
  glassBlue: 51,
  glassGreen: 52,
  glassBronze: 53,
  glassSilver: 54,
  /** A window without its glass: the same room, and nothing that mirrors. */
  open: 55,
} as const;
export type GlassLayer = 50 | 51 | 52 | 53 | 54;

/** The room behind a window. All its panes are given the same numbers, so that they show one room. */
export interface Room {
  /** Its middle along the wall and its floor (m), and how wide it is. */
  readonly middle: number;
  readonly floor: number;
  readonly width: number;
  /** Two numbers of its own, 0 … 1: who lives there, and how. */
  readonly own: number;
  readonly taste: number;
  readonly office: boolean;
}
/** The widest room there is (m): its width is kept in one byte. */
export const WIDEST_ROOM = 12.75;

/**
 * Collects the triangles of a chunk in plain arrays that grow.
 * Why not lists of numbers: a block of houses has half a million of them, and pushing those one by
 * one is what you would feel as a hitch.
 */
export class CityGeometry {
  private position = new Float32Array(3 * 4096);
  private normal = new Int8Array(4 * 4096);
  private uv = new Float32Array(2 * 4096);
  private layer = new Float32Array(4096);
  private tint = new Uint8Array(4 * 4096);
  private index = new Uint32Array(6 * 2048);
  /** What sticks out of the walls and throws a shadow on them: x0, z0, x1, z1 and height of each. */
  readonly ledges: number[] = [];
  private vertices = 0;
  private corners = 0;

  get triangles(): number {
    return this.corners / 3;
  }

  /** Adds a corner; `shade` darkens it (1 not at all). */
  vertex(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    skin: Skin,
    shade = 1,
  ): void {
    if (this.vertices === this.layer.length) this.grow();
    const i = this.vertices++;
    this.position[i * 3] = x;
    this.position[i * 3 + 1] = y;
    this.position[i * 3 + 2] = z;
    this.normal[i * 4] = nx * 127;
    this.normal[i * 4 + 1] = ny * 127;
    this.normal[i * 4 + 2] = nz * 127;
    this.uv[i * 2] = u;
    this.uv[i * 2 + 1] = v;
    this.layer[i] = skin.layer;
    this.tint[i * 4] = Math.min(255, skin.tint[0] * 255);
    this.tint[i * 4 + 1] = Math.min(255, skin.tint[1] * 255);
    this.tint[i * 4 + 2] = Math.min(255, skin.tint[2] * 255);
    this.tint[i * 4 + 3] = Math.min(255, shade * 255);
  }

  triangle(a: number, b: number, c: number): void {
    if (this.corners + 3 > this.index.length) {
      const more = new Uint32Array(this.index.length * 2);
      more.set(this.index);
      this.index = more;
    }
    this.index[this.corners++] = a;
    this.index[this.corners++] = b;
    this.index[this.corners++] = c;
  }

  /** The last four corners, counter-clockwise, as a quad. */
  closeQuad(): void {
    const a = this.vertices - 4;
    this.triangle(a, a + 1, a + 2);
    this.triangle(a, a + 2, a + 3);
  }

  /** How many corners the index has so far. */
  get indices(): number {
    return this.corners;
  }

  /** The number the next corner will have. */
  get next(): number {
    return this.vertices;
  }

  build(): BufferGeometry {
    const n = this.vertices;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.position.slice(0, n * 3), 3));
    g.setAttribute('normal', new BufferAttribute(this.normal.slice(0, n * 4), 4, true));
    g.setAttribute('uv', new BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('_layer', new BufferAttribute(this.layer.slice(0, n), 1));
    g.setAttribute('_tint', new BufferAttribute(this.tint.slice(0, n * 4), 4, true));
    const index = this.index.slice(0, this.corners);
    g.setIndex(new BufferAttribute(n > 65535 ? index : new Uint16Array(index), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  private grow(): void {
    const twice = <T extends Float32Array | Int8Array | Uint8Array>(from: T): T => {
      const more = new (from.constructor as new (n: number) => T)(from.length * 2);
      more.set(from);
      return more;
    };
    this.position = twice(this.position);
    this.normal = twice(this.normal);
    this.uv = twice(this.uv);
    this.layer = twice(this.layer);
    this.tint = twice(this.tint);
  }
}
