import {
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Object3D,
  type SkinnedMesh,
} from 'three';
import type { Node } from 'three/webgpu';
import {
  attribute,
  float,
  Fn,
  materialColor,
  mix,
  normalGeometry,
  normalMap,
  normalViewGeometry,
  positionGeometry,
  select,
  smoothstep,
  step,
  texture,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { ShapedStandardMaterial, wornColour } from '../render/shapedMaterials';
import type { LookView, MaskShape } from '@heist/shared';
import { dressedRegion } from './clothRegions';

/** How much of an earned colour shows on the top: it is a reward, so it must be plain to see. */
const DYE = 0.92;
/** The masks that are cloth or rubber drawn over the face itself. */
const ON_THE_FACE: ReadonlySet<MaskShape> = new Set(['bandana', 'balaclava', 'clown']);
/** The band of a visor: how wide (m), how high, and how far round the head (rad). */
const VISOR = { radius: 0.086, height: 0.046, round: 2.7 };
/** From the tip of the nose to the middle of the eyes, and back to the middle of the head (m). */
const EYES_ABOVE_NOSE = 0.04;
const NOSE_TO_MIDDLE = 0.105;

/** The meshes of one person, and where their nose is. */
interface Parts {
  readonly heads: readonly SkinnedMesh[];
  readonly tops: readonly SkinnedMesh[];
  /** Loose strands of hair. */
  readonly strands: readonly SkinnedMesh[];
  readonly nose: Vector3;
  readonly headBone: Object3D;
  /** From the space the body was modelled in to the head bone's. */
  readonly toHead: Matrix4;
}

/**
 * Earned colours and masks on a person in real clothes. The top is dyed, its folds kept; a mask is
 * drawn over the wearer's own face in the shader, so it fits whoever wears it and costs no draw call.
 * Everything is measured from the tip of the nose, which any head has.
 * Why a class of its own: the painted bodies only need a colour changed ({@link applyClothing}); a
 * character need not know which of the two it wears.
 */
export class DressedLook {
  private hard: Object3D | undefined;

  private constructor(private readonly parts: Parts) {}

  /** For a body in real clothes; undefined for the painted ones. */
  static of(model: Object3D): DressedLook | undefined {
    const all: SkinnedMesh[] = [];
    model.traverse((n) => {
      if ((n as SkinnedMesh).isSkinnedMesh) all.push(n as SkinnedMesh);
    });
    const named = (name: string) =>
      all.filter((m) => (m.material as MeshStandardMaterial).name === `rocketbox_${name}`);
    const heads = named('head');
    const [head] = heads;
    const bone = head?.skeleton.bones.findIndex((b) => b.name === 'Head') ?? -1;
    const headBone = head?.skeleton.bones[bone];
    const toHead = head?.skeleton.boneInverses[bone];
    if (!head || !headBone || !toHead) return undefined;
    return new DressedLook({
      heads,
      tops: named('body'),
      strands: named('opacity'),
      nose: noseOf(head.geometry),
      headBone,
      toHead,
    });
  }

  wear(look: LookView): void {
    const { heads, tops, strands, nose } = this.parts;
    for (const top of tops)
      restyle(top, look.outfit === undefined ? undefined : (m) => dyed(m, look.outfit as number));
    const { mask } = look;
    const drawn = mask && ON_THE_FACE.has(mask.shape);
    for (const head of heads)
      restyle(head, drawn ? (m) => masked(m, mask.shape, mask.color, nose) : undefined);
    // Loose hair would stand out through the wool.
    for (const s of strands) s.layers.set(mask?.shape === 'balaclava' ? HIDDEN : 0);
    this.hard?.removeFromParent();
    this.hard = mask && hardPart(mask.shape, mask.color);
    if (!this.hard) return;
    this.hard.applyMatrix4(
      new Matrix4().makeTranslation(nose.x, nose.y, nose.z).premultiply(this.parts.toHead),
    );
    this.parts.headBone.add(this.hard);
  }
}

/** A layer no camera looks at. (`visible` is taken: it says which of the near and far bodies shows.) */
const HIDDEN = 31;

const plain = new WeakMap<SkinnedMesh, MeshStandardMaterial>();

/** Gives a mesh a changed copy of its own material, or its own back. */
function restyle(
  mesh: SkinnedMesh,
  change: ((own: MeshStandardMaterial) => ShapedStandardMaterial) | undefined,
): void {
  const own = plain.get(mesh) ?? (mesh.material as MeshStandardMaterial);
  plain.set(mesh, own);
  if (mesh.material !== own) (mesh.material as MeshStandardMaterial).dispose();
  mesh.material = own;
  if (!change) return;
  if (own.name === 'rocketbox_body') markTop(mesh);
  mesh.material = change(own);
}

/** Marks what each vertex belongs to, once for everybody who shares the geometry. */
export function markTop(mesh: SkinnedMesh): void {
  const { geometry } = mesh;
  if (geometry.hasAttribute('region')) return;
  const regionOf = dressedRegion(mesh);
  const { count } = geometry.getAttribute('position');
  geometry.setAttribute(
    'region',
    new Float32BufferAttribute(
      Float32Array.from({ length: count }, (_, i) => regionOf(i)),
      1,
    ),
  );
}

const noses = new WeakMap<BufferGeometry, Vector3>();

/** The foremost point in the middle of the face (the body is modelled upright, facing +z). */
function noseOf(geometry: BufferGeometry): Vector3 {
  let nose = noses.get(geometry);
  if (nose) return nose;
  nose = new Vector3(0, 0, -Infinity);
  const at = geometry.getAttribute('position');
  for (let i = 0; i < at.count; i++)
    if (Math.abs(at.getX(i)) < 0.015 && at.getZ(i) > nose.z) nose.set(0, at.getY(i), at.getZ(i));
  noses.set(geometry, nose);
  return nose;
}

type Vec3 = Node<'vec3'>;
type Float = Node<'float'>;

/** Colours are read from whoever is being drawn, so that everybody's dye is one compiled program. */
const baseColour = materialColor as unknown as Node<'vec4'>;
const mapOf = (material: MeshStandardMaterial) => {
  if (!material.map) return undefined;
  const { map } = material;
  return texture(map, uv());
};

/** Nodes made once per body, however many people wear it. */
const dyes = new WeakMap<MeshStandardMaterial, Node<'vec4'>>();

function dyed(own: MeshStandardMaterial, color: number): ShapedStandardMaterial {
  const material = ShapedStandardMaterial.from(own);
  material.userData.dye = new Color(color);
  let nodes = dyes.get(own);
  if (!nodes) dyes.set(own, (nodes = dyeNodes(own)));
  material.colorNode = nodes;
  return material;
}

/** What separates light from dark. */
const GREY = vec3(0.3, 0.6, 0.1);
/** Added to both sides, it keeps the sheen on a black jacket from counting as another cloth. */
const SHEEN = 0.02;

function dyeNodes(own: MeshStandardMaterial): Node<'vec4'> {
  // Written by the build tool: the garment as it is. Without it, middle grey.
  const { garment = [0.2, 0.2, 0.2] } = own.userData as { garment?: number[] };
  const [r = 0.2, g = 0.2, b = 0.2] = garment;
  const cloth = r * 0.3 + g * 0.6 + b * 0.1 + SHEEN;
  const tint = (r - b) / cloth;
  return Fn(() => {
    const region = attribute<'float'>('region', 'float');
    const top = varying(
      select(region.greaterThan(0.5).and(region.lessThan(1.5)), float(1), float(0)),
    );
    // Only what is made of the same cloth takes the dye: skin, the shirt under a jacket and buckles
    // are much lighter. Judged by the cloth around it, so that a bright thread is no hole in the colour.
    const near = mapOf(own)?.level(float(3)).rgb ?? vec3(r, g, b);
    const nearGrey = near.dot(GREY).add(SHEEN);
    // A faded shoulder is lighter too, but keeps the tint of the rest.
    const alike = near.r
      .sub(near.b)
      .div(nearGrey)
      .div(float(Math.abs(tint) < 0.05 ? 1 : tint))
      .clamp(0, 1);
    const limit = alike.mul(0.55).add(1).mul(2.4);
    // The folds of the cloth, a little softer: on dark leather they span a wider range than on wool.
    const fold = baseColour.rgb.dot(GREY).add(SHEEN).div(cloth).pow(0.8).clamp(0.25, 1.6);
    const same = smoothstep(limit.mul(0.92), limit.mul(1.08), nearGrey.div(cloth)).oneMinus();
    return vec4(
      mix(baseColour.rgb, wornColour('dye').mul(fold), top.mul(same).mul(float(DYE))),
      baseColour.a,
    );
  })();
}

/** 1 below the edge and 0 above it, over `soft` to either side. */
const below = (edge: Float, soft: number, at: Float) =>
  smoothstep(edge.sub(soft), edge.add(soft), at).oneMinus();
const above = (edge: Float, soft: number, at: Float) =>
  smoothstep(edge.sub(soft), edge.add(soft), at);

/** How far into (below 1) or out of an eye hole this is. */
const eyeHole = (p: Vec3) =>
  vec2(p.x.abs(), p.y).sub(vec2(0.031, EYES_ABOVE_NOSE)).div(vec2(0.017, 0.011)).length();

/**
 * What each mask covers. `p` is a point of the head, from the tip of the nose: x to the side, y up,
 * z ahead (m). Gives how much of the skin there is covered.
 */
const COVERS: Partial<Record<MaskShape, (p: Vec3, soft: number) => Float>> = {
  bandana(p, soft) {
    // Over the bridge of the nose, under the eyes, above the ears, tied at the back.
    const front = above(float(-0.085), soft, p.z);
    const bridge = smoothstep(0, 0.02, p.x.abs()).oneMinus().mul(0.01).add(0.016);
    const top = mix(float(0.032), bridge, front);
    const bottom = mix(float(-0.03), float(-0.125), smoothstep(-0.16, -0.06, p.z));
    // A ponytail hangs out over the knot.
    return below(top, soft, p.y)
      .mul(above(bottom, soft, p.y))
      .mul(step(-0.262, p.z));
  },
  balaclava(p, soft) {
    const slot = vec2(p.x.abs().sub(0.036).max(0), p.y.sub(EYES_ABOVE_NOSE));
    const hole = slot.div(vec2(0.022, 0.019)).length();
    return mix(float(1), above(float(1), soft * 40, hole), above(float(-0.085), soft, p.z));
  },
  clown(p, soft) {
    // The party mask: the face, from the hairline to the chin.
    const face = p.xy.sub(vec2(0, 0.012)).div(vec2(0.08, 0.104)).length();
    return below(float(1), soft * 12, face)
      .mul(above(float(-0.085), soft, p.z))
      .mul(above(float(1), soft * 40, eyeHole(p)));
  },
};

/** What a mask is painted with: its colour, and for the party mask a face. */
function ink(shape: MaskShape, p: Vec3): Vec3 {
  const plain = wornColour('mask');
  if (shape !== 'clown') return plain;
  // A wide red grin, and dark diamonds round the eyes.
  const mouth = vec2(p.x.div(0.046), p.y.add(0.04).sub(p.x.mul(p.x).mul(14)).div(0.013)).length();
  const grin = mix(plain, vec3(0.45, 0.02, 0.02), smoothstep(0.98, 1.06, mouth).oneMinus());
  const gem = vec2(p.x.abs().sub(0.031), p.y.sub(EYES_ABOVE_NOSE)).abs().div(vec2(0.022, 0.036));
  return mix(grin, vec3(0.02), smoothstep(0.98, 1.04, gem.x.add(gem.y)).oneMinus());
}

/** The middle of the skull, from the tip of the nose. */
const SKULL = vec3(0, 0.035, -0.125);

type MaskNodes = Pick<
  ShapedStandardMaterial,
  'shapePositionNode' | 'shapeNormalNode' | 'colorNode' | 'normalNode'
>;
/** Nodes made once per head and mask; the colour is the wearer's. */
const masks = new WeakMap<MeshStandardMaterial, Map<MaskShape, MaskNodes>>();

function masked(
  own: MeshStandardMaterial,
  shape: MaskShape,
  color: number,
  nose: Vector3,
): ShapedStandardMaterial {
  const material = ShapedStandardMaterial.from(own);
  material.userData.mask = new Color(color);
  const made = masks.get(own) ?? new Map<MaskShape, MaskNodes>();
  masks.set(own, made);
  let nodes = made.get(shape);
  if (!nodes) made.set(shape, (nodes = maskNodes(own, shape, nose)));
  return Object.assign(material, nodes);
}

function maskNodes(own: MeshStandardMaterial, shape: MaskShape, nose: Vector3): MaskNodes {
  const covers = COVERS[shape] as (p: Vec3, soft: number) => Float;
  const tip = vec3(nose.x, nose.y, nose.z);
  const at = positionGeometry.sub(tip);
  const over = covers(at, 0.004);
  const fromSkull = at.sub(SKULL);
  // What is stretched over a face is smoother than the face.
  const outward = fromSkull.normalize();
  let place: Vec3 = positionGeometry.add(outward.mul(0.004).mul(over));
  if (shape === 'balaclava') {
    // Wool presses the hair flat.
    const away = fromSkull.div(vec3(0.088, 0.125, 0.122)).length();
    const behind = smoothstep(-0.13, -0.09, at.z).oneMinus();
    const beside = smoothstep(0.084, 0.092, at.x.abs());
    const hair = smoothstep(0.065, 0.085, at.y).max(behind.max(beside).mul(step(-0.06, at.y)));
    const pressed = mix(place, tip.add(SKULL).add(fromSkull.div(away)), hair);
    place = select(away.greaterThan(1), pressed, place);
  }
  const face = varying(at);
  const covered = covers(face, 0.0008);
  const skin = own.normalMap
    ? normalMap(texture(own.normalMap, uv()), vec2(own.normalScale.x, own.normalScale.y))
    : normalViewGeometry;
  return {
    shapePositionNode: place,
    shapeNormalNode: mix(normalGeometry, outward, over.mul(0.5)).normalize(),
    colorNode: vec4(mix(baseColour.rgb, ink(shape, face), covered), baseColour.a),
    normalNode: mix(skin as Vec3, normalViewGeometry, covered).normalize(),
  };
}

const visorShape = (() => {
  let shape: BufferGeometry | undefined;
  return () =>
    (shape ??= new CylinderGeometry(
      VISOR.radius,
      VISOR.radius * 0.96,
      VISOR.height,
      20,
      1,
      true,
      -VISOR.round / 2,
      VISOR.round,
    )
      .scale(1, 1, 1.12)
      .translate(0, EYES_ABOVE_NOSE + 0.003, 0.004 - NOSE_TO_MIDDLE));
})();
const noseShape = (() => {
  let shape: BufferGeometry | undefined;
  return () => (shape ??= new SphereGeometry(0.02, 12, 9).translate(0, 0.001, 0));
})();

/** The stiff part of a mask, if it has one, around the tip of the nose and facing +z. */
function hardPart(shape: MaskShape, color: number): Mesh | undefined {
  if (shape === 'visor')
    return new Mesh(
      visorShape(),
      new MeshStandardMaterial({ color, roughness: 0.2, metalness: 0.1, side: DoubleSide }),
    );
  if (shape === 'clown')
    return new Mesh(noseShape(), new MeshStandardMaterial({ color: 0xd62d20, roughness: 0.45 }));
  return undefined;
}
