import { CanvasTexture, Color, RepeatWrapping, SRGBColorSpace, Vector2, Vector4 } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  cameraViewMatrix,
  dFdx,
  dFdy,
  float,
  fwidth,
  hash,
  int,
  mix,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  texture as sample,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { SeededRng } from '@heist/shared';
import { lampGlow } from '../../render/rooms';
import { hollows } from '../../render/wetGround';
import type { SurfaceTextures } from '../city/building/surfaces';
import { loadBankPictures, pictureOf, plainPictures, type BankPicture } from './bankPictures';

/** How stone is cut: slabs of `w` × `h` m, every other row pushed along by `shift` of a slab. */
interface Slabs {
  readonly w: number;
  readonly h: number;
  readonly shift?: number;
  /** Width of the joint (m), and how light it is (1: as light as the stone). */
  readonly gap?: number;
  readonly joint?: number;
  /** How much the slabs differ from each other in colour. */
  readonly differ?: number;
  /** A small square of another stone let in where four slabs meet. */
  readonly inset?: { readonly picture: BankPicture; readonly size: number };
}

/** What a surface is made of. Texture coordinates are metres everywhere in a bank. */
export interface SurfaceStyle {
  readonly picture: BankPicture;
  /** Multiplies the picture; white shows it as it is. */
  readonly tint?: number;
  /** Shows the picture this many times larger. */
  readonly scale?: number;
  /** Multiplies the roughness of the picture. */
  readonly rough?: number;
  readonly metal?: number;
  /** How much of the picture's stains and grain shows (1: all; 0: its average colour). */
  readonly grain?: number;
  /** How deep its relief looks. */
  readonly relief?: number;
  readonly slabs?: Slabs;
}

const ASHLAR: Slabs = { w: 0.7, h: 0.35, shift: 0.5, gap: 0.008, joint: 0.5, differ: 0.16 };

/** Every surface a bank is drawn with, inside and out. */
export const SURFACES = {
  // Floors: from terrazzo in the smallest bank to white marble with black insets in the richest.
  terrazzo: {
    picture: 'granite',
    tint: 0xd9cfc0,
    rough: 2.2,
    slabs: { w: 0.6, h: 0.6, differ: 0.05 },
  },
  travertineFloor: { picture: 'travertine', rough: 1.6, slabs: { w: 0.9, h: 0.6, shift: 0.5 } },
  creamFloor: {
    picture: 'marbleCream',
    slabs: { w: 1, h: 1, inset: { picture: 'marbleGreen', size: 0.13 } },
  },
  marble: {
    picture: 'marbleWhite',
    slabs: { w: 1, h: 1, inset: { picture: 'marbleBlack', size: 0.13 } },
  },
  stairs: { picture: 'marbleCream', rough: 1.8 },
  /** The band round a stone floor, the foot of a marble wall. */
  darkMarble: { picture: 'marbleGreen', slabs: { w: 1.2, h: 1.2, joint: 0.8 } },
  wood: { picture: 'parquet', rough: 3.6, tint: 0xf0e2d2 },
  carpet: { picture: 'carpet', tint: 0x3d4a66, relief: 1.3 },
  carpetRed: { picture: 'carpet', tint: 0x6e2a2c, relief: 1.3 },
  tile: { picture: 'plaster', tint: 0xf4f5f2, rough: 0.22, slabs: { w: 0.3, h: 0.3, joint: 0.55 } },
  steel: {
    picture: 'brushed',
    tint: 0x9aa1a8,
    metal: 0.85,
    rough: 0.75,
    slabs: { w: 1, h: 1, gap: 0.006, joint: 0.25, differ: 0.14 },
  },
  // Walls and ceilings.
  plaster: { picture: 'plaster', tint: 0xfff3dd, relief: 0.4, grain: 0.3 },
  dado: { picture: 'plaster', tint: 0x8d9b8c, rough: 0.55, relief: 0.35, grain: 0.3 },
  panel: { picture: 'rosewood', rough: 0.85 },
  steelWall: {
    picture: 'brushed',
    tint: 0x8f969e,
    metal: 0.85,
    rough: 0.8,
    slabs: { w: 1.2, h: 0.72, gap: 0.008, joint: 0.2, differ: 0.12 },
  },
  marbleWall: { picture: 'marbleCream', slabs: { w: 1.2, h: 0.9, joint: 0.6, gap: 0.002 } },
  ceiling: { picture: 'plaster', tint: 0xffffff, relief: 0.2, grain: 0.12 },
  acoustic: {
    picture: 'plaster',
    tint: 0xffffff,
    relief: 1.4,
    grain: 0.5,
    slabs: { w: 0.6, h: 0.6, gap: 0.02, joint: 1.25, differ: 0.03 },
  },
  moulding: { picture: 'plaster', tint: 0xffffff, rough: 0.7, relief: 0.15, grain: 0.1 },
  counter: { picture: 'rosewood', rough: 0.55 },
  trim: { picture: 'rosewood', rough: 0.7, tint: 0xd8c8bc },
  // Outside. Cladding by tier (BankLayout.cladding).
  stone: { picture: 'granite', tint: 0xa59c8e, rough: 9, slabs: ASHLAR },
  sandstone: { picture: 'travertine', tint: 0xe0b684, rough: 8, slabs: ASHLAR },
  granite: { picture: 'granite', tint: 0x777a83, rough: 5, slabs: ASHLAR },
  limestone: { picture: 'travertine', tint: 0xf3ead8, rough: 8, slabs: ASHLAR },
  whitestone: { picture: 'marbleWhite', rough: 4, slabs: ASHLAR },
  facadeStone: { picture: 'marbleCream', rough: 3 },
  roof: { picture: 'plaster', tint: 0x4b4d50 },
  brass: { picture: 'brushed', tint: 0xe2b45c, metal: 1, rough: 0.6 },
} as const satisfies Record<string, SurfaceStyle>;
type Photographed = keyof typeof SURFACES;

/** Surfaces drawn in code: notes, and the little doors of the deposit boxes. */
const DRAWN = {
  deposit: { base: 0x8a9097, roughness: 0.3, metalness: 0.75 },
  cash: { base: 0x7e9a6a, roughness: 0.8, metalness: 0 },
  cashTwin: { base: 0x93ab7c, roughness: 0.8, metalness: 0 },
  cashLoose: { base: 0x6b8a5e, roughness: 0.85, metalness: 0 },
} as const;
type Drawn = keyof typeof DRAWN;

export type BankSurface = Photographed | Drawn | 'lamp';
export type BankMaterials = Readonly<Record<BankSurface, MeshStandardNodeMaterial>>;

/** The pictures every bank material reads; the real ones take the place of the plain ones. */
export class BankPictures {
  private readonly plain = plainPictures();
  readonly colour = sample(this.plain.colour);
  readonly relief = sample(this.plain.relief);

  show({ colour, relief }: SurfaceTextures): void {
    this.colour.value = colour;
    this.relief.value = relief;
  }

  async load(): Promise<void> {
    this.show(await loadBankPictures());
  }
}

/**
 * A photographed surface, cut into slabs if it is stone. No two slabs show the same piece of the
 * picture, and each lies a hair differently, so that a polished floor mirrors a room in pieces, as
 * real ones do.
 * Everything a style says is a uniform, not a number in the shader. Why: all of them are then one
 * shader, compiled once.
 */
function photographed(name: string, style: SurfaceStyle, from: BankPictures) {
  const m = new MeshStandardNodeMaterial({ name: `bank-${name}` });
  const { layer, metres, colour } = pictureOf(style.picture);
  const { w = 0, h = 1, shift = 0, gap = 0.003, joint = 0.45 } = style.slabs ?? {};
  const { differ = 0.08, inset } = style.slabs ?? {};
  const size = uniform(metres * (style.scale ?? 1));
  const cut = uniform(new Vector4(w || 1, h, shift, gap));
  const isCut = uniform(w ? 1 : 0);
  const look = uniform(new Vector2(joint, differ));
  const other = inset ? pictureOf(inset.picture) : { layer, metres };
  const letIn = uniform(new Vector2(inset?.size ?? 0, other.layer));
  const own = uniform(layer);

  const at = uv();
  const row = at.y.div(cut.y).floor();
  const across = at.x.div(cut.x).add(row.mod(2).mul(cut.z)).toVar();
  const cell = vec2(across.floor(), row).toVar();
  const seed = cell.x.mul(13.7).add(cell.y.mul(71.3)).add(positionWorld.y.div(3).floor().mul(5));
  const chance = vec3(hash(seed), hash(seed.add(0.37)), hash(seed.add(0.71)))
    .mul(isCut)
    .toVar();
  /** Metres to the nearest edge of the slab, across and up. */
  const inside = vec2(across.fract(), at.y.div(cut.y).fract()).toVar();
  const edge = inside.min(inside.oneMinus()).mul(cut.xy).toVar();
  const isInset = edge.x.add(edge.y).lessThan(letIn.x).toVar();
  // Turned by quarters, and moved: every slab is sawn from another part of the block.
  const flat = at.div(size).toVar();
  const turned = chance.x.greaterThan(0.5).select(vec2(flat.y, flat.x.negate()), flat);
  const place = turned.add(chance.yz.mul(17));
  // The step from one slab to the next is none for the picture: its size comes from the metres.
  const [dx, dy] = [dFdx(flat), dFdy(flat)];
  const index = int(isInset.select(letIn.y, own).add(0.5)).toVar();
  const photo = from.colour.sample(place).depth(index).grad(dx, dy).toVar();
  const detail = from.relief.sample(place).depth(index).grad(dx, dy).toVar();

  const dot = fwidth(at).length().mul(0.7).max(0.0005);
  const seam = smoothstep(cut.w.mul(0.5).sub(dot), cut.w.mul(0.5).add(dot), edge.x.min(edge.y));
  // From far off a joint is thinner than a dot: it fades to its share of the picture.
  const joints = mix(float(1), seam, cut.w.div(dot).mul(1.5).clamp(0, 1).mul(isCut)).toVar();
  const shade = chance.z.sub(0.5).mul(look.y).add(1);
  const tint = uniform(new Color(style.tint ?? 0xffffff)) as unknown as Node<'vec3'>;
  const mean = uniform(new Color(colour)) as unknown as Node<'vec3'>;
  const grain = isInset.select(1, uniform(style.grain ?? 1));
  m.colorNode = mix(mean, photo.rgb, grain)
    .mul(isInset.select(vec3(1), tint))
    .mul(shade)
    .mul(mix(look.x, float(1), joints));
  // Where people walk and lean, it is a little duller.
  const worn = sample(hollows(), positionWorld.xz.add(positionWorld.y).div(9)).r.sub(0.35).max(0);
  m.roughnessNode = detail.b
    .mul(uniform(style.rough ?? 1))
    .add(worn.mul(0.12))
    .add(joints.oneMinus().mul(0.4))
    .clamp(0.05, 1);
  m.metalnessNode = uniform(style.metal ?? 0).mul(joints);

  const n = normalWorldGeometry;
  const level = n.y.abs().greaterThan(0.7);
  const alongX = n.x
    .abs()
    .greaterThan(n.z.abs())
    .select(vec3(0, 0, 1), vec3(1, 0, 0));
  const right = level.select(vec3(1, 0, 0), alongX);
  const top = level.select(vec3(0, 0, 1), vec3(0, 1, 0));
  const tip = detail.xy
    .mul(2)
    .sub(1)
    .mul(uniform(style.relief ?? 1))
    .add(chance.xy.sub(0.5).mul(0.006));
  m.normalNode = cameraViewMatrix
    .transformDirection(right.mul(tip.x).add(top.mul(tip.y)).add(n))
    .normalize() as Node<'vec3'>;
  return m;
}

/**
 * One material per surface, shared by every bank. They show plain colours until `pictures.load()`
 * has brought the photographs.
 */
export function createBankMaterials(pictures = new BankPictures()): BankMaterials {
  const out = {} as Record<BankSurface, MeshStandardNodeMaterial>;
  for (const [name, style] of Object.entries(SURFACES) as [Photographed, SurfaceStyle][])
    out[name] = photographed(name, style, pictures);
  out.lamp = new MeshStandardNodeMaterial({ name: 'bank-lamp', color: 0x222222, roughness: 0.4 });
  out.lamp.emissiveNode = lampGlow();
  for (const name of Object.keys(DRAWN) as Drawn[]) {
    const { base, roughness, metalness } = DRAWN[name];
    const map = paint(name);
    out[name] = new MeshStandardNodeMaterial({
      name: `bank-${name}`,
      color: map ? 0xffffff : base,
      roughness,
      metalness,
      ...(map ? { map } : {}),
    });
  }
  return out;
}

const PX = 256;
const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** Draws the surfaces that are no photograph, from a fixed seed. */
const PAINTERS: Readonly<Record<Drawn, (g: CanvasRenderingContext2D, r: SeededRng) => void>> = {
  deposit: (g) => {
    // A wall of small doors, 4 × 4 to the metre, each with a brass keyhole and number plate.
    g.fillStyle = css(DRAWN.deposit.base);
    g.fillRect(0, 0, PX, PX);
    const c = PX / 4;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const x = i * c;
        const y = j * c;
        g.fillStyle = 'rgba(30,34,38,0.9)';
        g.fillRect(x, y, c, 3);
        g.fillRect(x, y, 3, c);
        g.fillStyle = 'rgba(255,255,255,0.12)';
        g.fillRect(x + 5, y + 5, c - 10, 3);
        g.fillStyle = '#c8a14a';
        g.fillRect(x + c / 2 - 3, y + c / 2 - 3, 6, 6);
        g.fillRect(x + c / 2 - 8, y + 10, 16, 5);
      }
  },
  cash: (g) => {
    // A bundle of notes seen side on: green paper with a paper band round the middle.
    g.fillStyle = css(DRAWN.cash.base);
    g.fillRect(0, 0, PX, PX);
    g.fillStyle = 'rgba(30,50,25,0.35)';
    for (let y = 0; y < PX; y += 6) g.fillRect(0, y, PX, 1);
    g.fillStyle = '#e8e2c8';
    g.fillRect(PX * 0.42, 0, PX * 0.16, PX);
  },
  cashTwin: (g) => {
    // Fresher notes held by two thin bands near the ends.
    g.fillStyle = css(DRAWN.cashTwin.base);
    g.fillRect(0, 0, PX, PX);
    g.fillStyle = 'rgba(30,50,25,0.3)';
    for (let y = 0; y < PX; y += 5) g.fillRect(0, y, PX, 1);
    g.fillStyle = '#d6b45a';
    g.fillRect(PX * 0.2, 0, PX * 0.07, PX);
    g.fillRect(PX * 0.73, 0, PX * 0.07, PX);
  },
  cashLoose: (g, r) => {
    // Loose, worn notes with no band: ragged edges of darker and lighter paper.
    g.fillStyle = css(DRAWN.cashLoose.base);
    g.fillRect(0, 0, PX, PX);
    for (let y = 0; y < PX; y += 4) {
      g.fillStyle = `rgba(${r.next() > 0.5 ? '20,35,18' : '200,215,170'},${0.12 + r.next() * 0.18})`;
      g.fillRect(0, y, PX, 2);
    }
  },
};

function paint(surface: Drawn): CanvasTexture | undefined {
  const canvas = typeof document === 'undefined' ? undefined : document.createElement('canvas');
  const g = canvas?.getContext('2d', { willReadFrequently: true });
  if (!canvas || !g) return undefined; // no canvas (tests, headless): plain colours
  canvas.width = PX;
  canvas.height = PX;
  PAINTERS[surface](g, new SeededRng(`bank-surface:${surface}`));
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
