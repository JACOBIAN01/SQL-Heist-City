import { Color, Vector4, type Texture } from 'three';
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
import { obeyBlackout } from '../../render/blackout';
import { mipStep } from '../../render/mipBias';
import { noMotion } from '../../render/noMotion';
import { beaconGlow, lampGlow } from '../../render/rooms';
import { hollows } from '../../render/wetGround';
import type { SurfaceTextures } from '../city/building/surfaces';
import { printNotes } from './bankNotes';
import { printBooks, printPapers, printScreen } from './furniture/bankPrints';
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
    grain: 0.5,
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
    grain: 0.5,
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
  // The vault: turned steel, painted steel, and gold.
  doorSteel: { picture: 'brushed', tint: 0xd4d8dc, metal: 1, rough: 0.62, grain: 0.7 },
  darkSteel: { picture: 'brushed', tint: 0x4a5058, metal: 0.8, rough: 1.5, grain: 0.6 },
  gold: { picture: 'brushed', tint: 0xffc850, metal: 1, rough: 0.45, grain: 0.4 },
  // Furniture: polished wood, leather, a woven rug, columns cut from one block, screens' cases.
  walnut: { picture: 'walnut', tint: 0xb07a55, rough: 0.7, grain: 0.75 },
  leatherGreen: { picture: 'leather', tint: 0x3f6b52, rough: 0.9, scale: 0.5 },
  rugEdge: { picture: 'carpet', tint: 0x2a2438, relief: 1.6 },
  rugGold: { picture: 'carpet', tint: 0xc79a54, relief: 1.6 },
  columnStone: { picture: 'marbleCream' },
  steelPlain: { picture: 'brushed', tint: 0xb8bdc2, metal: 1, rough: 0.8, grain: 0.8 },
  plastic: { picture: 'plaster', tint: 0x1c1e22, rough: 0.6, relief: 0.3, grain: 0.1 },
} as const satisfies Record<string, SurfaceStyle>;
export type Photographed = keyof typeof SURFACES;
/** Besides those: what glows, what is clear, and what is printed. */
export type BankSurface =
  Photographed | 'lamp' | 'shade' | 'beacon' | 'glass' | 'cash' | 'books' | 'papers' | 'screen';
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

/** What a style says, as numbers for the shader: kept in each material's `userData`. */
interface StyleNumbers {
  /** Size of a slab (m), how far every other row is pushed along, width of the joint (m). */
  readonly cut: Vector4;
  /** How light the joint is, how much slabs differ, size of the inset (m), its picture. */
  readonly look: Vector4;
  /** The tint, and how much of the grain shows. */
  readonly tint: Vector4;
  /** The picture's average colour, and what multiplies its roughness. */
  readonly mean: Vector4;
  /** Metres the picture covers, 1 if cut into slabs, depth of the relief, metalness. */
  readonly make: Vector4;
  /** Which picture. */
  readonly layer: Vector4;
}

const withFourth = (colour: Color, w: number) => new Vector4(colour.r, colour.g, colour.b, w);

function numbersOf(style: SurfaceStyle): StyleNumbers {
  const { layer, metres, colour } = pictureOf(style.picture);
  const { w = 0, h = 1, shift = 0, gap = 0.003, joint = 0.45 } = style.slabs ?? {};
  const { differ = 0.08, inset } = style.slabs ?? {};
  const insetLayer = inset ? pictureOf(inset.picture).layer : layer;
  return {
    cut: new Vector4(w || 1, h, shift, gap),
    look: new Vector4(joint, differ, inset?.size ?? 0, insetLayer),
    tint: withFourth(new Color(style.tint ?? 0xffffff), style.grain ?? 1),
    mean: withFourth(new Color(colour), style.rough ?? 1),
    make: new Vector4(metres * (style.scale ?? 1), w ? 1 : 0, style.relief ?? 1, style.metal ?? 0),
    layer: new Vector4(layer),
  };
}

/** One of the {@link StyleNumbers} of whichever material is being drawn. */
const styleNumber = (name: keyof StyleNumbers) =>
  uniform(new Vector4()).onObjectUpdate(
    ({ material }) => (material as { userData: Partial<StyleNumbers> } | null)?.userData[name],
  );

type PhotoNodes = Pick<
  MeshStandardNodeMaterial,
  'colorNode' | 'roughnessNode' | 'metalnessNode' | 'normalNode'
>;

/**
 * A photographed surface, cut into slabs if it is stone. No two slabs show the same piece of the
 * picture, and each lies a hair differently, so that a polished floor mirrors a room in pieces, as
 * real ones do.
 *
 * Why (Flyweight): these nodes are made once and shared by every surface, and what a style says is
 * read from the material being drawn. three.js tells shaders apart by their nodes, so nodes of
 * their own would have each of the thirty-odd surfaces built anew, some 25 ms apiece.
 */
function photographed(from: BankPictures): PhotoNodes {
  const cut = styleNumber('cut');
  const look = styleNumber('look');
  const tinted = styleNumber('tint');
  const average = styleNumber('mean');
  const make = styleNumber('make');
  const own = styleNumber('layer').x;
  const [size, isCut] = [make.x, make.y];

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
  const isInset = edge.x.add(edge.y).lessThan(look.z).toVar();
  // Turned by quarters, and moved: every slab is sawn from another part of the block.
  const flat = at.div(size).toVar();
  const turned = chance.x.greaterThan(0.5).select(vec2(flat.y, flat.x.negate()), flat);
  const place = turned.add(chance.yz.mul(17));
  // The step from one slab to the next is none for the picture: its size comes from the metres.
  const [dx, dy] = [dFdx(flat).mul(mipStep), dFdy(flat).mul(mipStep)];
  const index = int(isInset.select(look.w, own).add(0.5)).toVar();
  const photo = from.colour.sample(place).depth(index).grad(dx, dy).toVar();
  const detail = from.relief.sample(place).depth(index).grad(dx, dy).toVar();

  const dot = fwidth(at).length().mul(0.7).max(0.0005);
  const seam = smoothstep(cut.w.mul(0.5).sub(dot), cut.w.mul(0.5).add(dot), edge.x.min(edge.y));
  // From far off a joint is thinner than a dot: it fades to its share of the picture.
  const joints = mix(float(1), seam, cut.w.div(dot).mul(1.5).clamp(0, 1).mul(isCut)).toVar();
  const shade = chance.z.sub(0.5).mul(look.y).add(1);
  const grain = isInset.select(1, tinted.w);
  const colorNode = mix(average.xyz, photo.rgb, grain)
    .mul(isInset.select(vec3(1), tinted.xyz))
    .mul(shade)
    .mul(mix(look.x, float(1), joints));
  // Where people walk and lean, it is a little duller.
  const worn = sample(hollows(), positionWorld.xz.add(positionWorld.y).div(9)).r.sub(0.35).max(0);
  const roughnessNode = detail.b
    .mul(average.w)
    .add(worn.mul(0.12))
    .add(joints.oneMinus().mul(0.4))
    .clamp(0.05, 1);
  const metalnessNode = make.w.mul(joints);

  const n = normalWorldGeometry;
  const level = n.y.abs().greaterThan(0.7);
  const alongX = n.x
    .abs()
    .greaterThan(n.z.abs())
    .select(vec3(0, 0, 1), vec3(1, 0, 0));
  const right = level.select(vec3(1, 0, 0), alongX);
  const top = level.select(vec3(0, 0, 1), vec3(0, 1, 0));
  const tip = detail.xy.mul(2).sub(1).mul(make.z).add(chance.xy.sub(0.5).mul(0.006));
  const normalNode = cameraViewMatrix
    .transformDirection(right.mul(tip.x).add(top.mul(tip.y)).add(n))
    .normalize() as Node<'vec3'>;
  return { colorNode, roughnessNode, metalnessNode, normalNode };
}

/** How bright a screen is. */
const SCREEN_GLOW = 0.9;

/** Something printed: its picture, or one plain colour where no picture can be drawn. */
const printed = (name: string, map: Texture | undefined, plain: number, roughness: number) =>
  new MeshStandardNodeMaterial({
    name: `bank-${name}`,
    color: map ? 0xffffff : plain,
    roughness,
    ...(map ? { map } : {}),
  });

/**
 * One material per surface, shared by every bank. They show plain colours until `pictures.load()`
 * has brought the photographs.
 */
export function createBankMaterials(pictures = new BankPictures()): BankMaterials {
  const out = {} as Record<BankSurface, MeshStandardNodeMaterial>;
  const nodes = photographed(pictures);
  for (const [name, style] of Object.entries(SURFACES) as [Photographed, SurfaceStyle][]) {
    const m = new MeshStandardNodeMaterial({ name: `bank-${name}` });
    out[name] = Object.assign(m, nodes);
    Object.assign(m.userData, numbersOf(style));
  }
  out.lamp = new MeshStandardNodeMaterial({ name: 'bank-lamp', color: 0x222222, roughness: 0.4 });
  out.lamp.emissiveNode = lampGlow();
  out.beacon = new MeshStandardNodeMaterial({
    name: 'bank-beacon',
    color: 0x7a0c0c,
    roughness: 0.15,
  });
  out.beacon.emissiveNode = beaconGlow();
  out.glass = new MeshStandardNodeMaterial({
    name: 'bank-glass',
    color: 0x30403e,
    roughness: 0.03,
    transparent: true,
    opacity: 0.1,
    depthWrite: false,
  });
  out.glass.mrtNode = noMotion();
  // The green glass of a banker's lamp, lit from within.
  out.shade = new MeshStandardNodeMaterial({
    name: 'bank-shade',
    color: 0x0d5a38,
    roughness: 0.12,
  });
  out.shade.emissiveNode = lampGlow().mul(vec3(0.002, 0.03, 0.011));
  out.cash = printed('cash', printNotes(), 0x93a884, 0.85);
  out.books = printed('books', printBooks(), 0x4a3a2c, 0.6);
  out.papers = printed('papers', printPapers(), 0xe8e6de, 0.8);
  const shown = printScreen();
  out.screen = printed('screen', undefined, 0x05070a, 0.25);
  out.screen.emissive.set(shown ? 0xffffff : 0x35506f);
  out.screen.emissiveMap = shown ?? null;
  out.screen.emissiveIntensity = SCREEN_GLOW;
  obeyBlackout(out.screen);
  return out;
}
