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
  type WebGLProgramParametersWithUniforms,
} from 'three';
import type { LookView, MaskShape } from '@heist/shared';
import { dressedRegion } from './clothRegions';

/** How much of an earned colour shows on the top: it is a reward, so it must be plain to see. */
const DYE = 0.92;
/** The masks that are cloth or rubber drawn over the face itself, as the shader numbers them. */
const ON_THE_FACE: Partial<Record<MaskShape, number>> = { bandana: 1, balaclava: 2, clown: 3 };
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
    const drawn = mask && ON_THE_FACE[mask.shape];
    for (const head of heads)
      restyle(head, drawn ? (m) => masked(m, drawn, mask.color, nose) : undefined);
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
  change: ((material: MeshStandardMaterial) => void) | undefined,
): void {
  const own = plain.get(mesh) ?? (mesh.material as MeshStandardMaterial);
  plain.set(mesh, own);
  if (mesh.material !== own) (mesh.material as MeshStandardMaterial).dispose();
  mesh.material = own;
  if (!change) return;
  if (own.name === 'rocketbox_body') markTop(mesh);
  const copy = own.clone();
  change(copy);
  mesh.material = copy;
}

/** Marks what each vertex belongs to, once for everybody who shares the geometry. */
function markTop(mesh: SkinnedMesh): void {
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

function dyed(material: MeshStandardMaterial, color: number): void {
  // Written by the build tool: the garment as it is. Without it, middle grey.
  const { garment = [0.2, 0.2, 0.2] } = material.userData as { garment?: number[] };
  const uniforms = {
    uDye: { value: new Color(color) },
    uGarment: { value: new Vector3().fromArray(garment) },
  };
  material.customProgramCacheKey = () => 'heist-dressed-dyed';
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float region;\nvarying float vTop;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvTop = region > 0.5 && region < 1.5 ? 1.0 : 0.0;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uDye;\nuniform vec3 uGarment;\nvarying float vTop;',
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
// Only what is made of the same cloth takes the dye: skin, the shirt under a jacket and buckles are
// much lighter. Judged by the cloth around it, so that a bright thread is no hole in the colour.
const vec3 GREY = vec3(0.3, 0.6, 0.1);
// The bit added to both keeps the sheen on a black jacket from counting as another cloth.
const float SHEEN = 0.02;
float cloth = dot(uGarment, GREY) + SHEEN;
vec3 near = textureLod(map, vMapUv, 3.0).rgb;
float around = (dot(near, GREY) + SHEEN) / cloth;
// A faded shoulder is lighter too, but keeps the tint of the rest.
float tint = (uGarment.r - uGarment.b) / cloth;
float alike = clamp((near.r - near.b) / (dot(near, GREY) + SHEEN) / (abs(tint) < 0.05 ? 1.0 : tint), 0.0, 1.0);
float limit = 2.4 * (1.0 + 0.55 * alike);
// The folds of the cloth, a little softer: on dark leather they span a wider range than on wool.
float fold = clamp(pow((dot(diffuseColor.rgb, GREY) + SHEEN) / cloth, 0.8), 0.25, 1.6);
float same = smoothstep(limit * 1.08, limit * 0.92, around);
diffuseColor.rgb = mix(diffuseColor.rgb, uDye * fold, vTop * same * ${DYE});`,
      );
  };
}

/**
 * What each mask covers. `p` is a point of the head, from the tip of the nose: x to the side, y up,
 * z ahead (m). Returns how much of the skin there is covered.
 */
const COVER = `
uniform int uMask;
uniform vec3 uNose;
// How far into (below 1) or out of an eye hole this is.
float eyeHole(vec3 p, vec2 size) {
  return length((vec2(abs(p.x), p.y) - vec2(0.031, ${EYES_ABOVE_NOSE})) / size);
}
float covered(vec3 p, float soft) {
  float front = smoothstep(-0.085 - soft, -0.085 + soft, p.z);
  if (uMask == 1) {
    // Over the bridge of the nose, under the eyes, above the ears, tied at the back.
    float top = mix(0.032, 0.016 + 0.010 * smoothstep(0.02, 0.0, abs(p.x)), front);
    float bottom = mix(-0.030, -0.125, smoothstep(-0.16, -0.06, p.z));
    // A ponytail hangs out over the knot.
    return smoothstep(top + soft, top - soft, p.y) * smoothstep(bottom - soft, bottom + soft, p.y)
      * step(-0.262, p.z);
  }
  if (uMask == 2) {
    vec2 slot = vec2(max(abs(p.x) - 0.036, 0.0), p.y - ${EYES_ABOVE_NOSE});
    float hole = length(slot / vec2(0.022, 0.019));
    return mix(1.0, smoothstep(1.0 - soft * 40.0, 1.0 + soft * 40.0, hole), front);
  }
  // The party mask: the face, from the hairline to the chin.
  float face = length((p.xy - vec2(0.0, 0.012)) / vec2(0.080, 0.104));
  return smoothstep(1.0 + soft * 12.0, 1.0 - soft * 12.0, face) * front
    * smoothstep(1.0 - soft * 40.0, 1.0 + soft * 40.0, eyeHole(p, vec2(0.017, 0.011)));
}`;

function masked(material: MeshStandardMaterial, mask: number, color: number, nose: Vector3): void {
  const uniforms = {
    uMask: { value: mask },
    uNose: { value: nose },
    uMaskColor: { value: new Color(color) },
  };
  material.customProgramCacheKey = () => 'heist-dressed-masked';
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vFace;\n${COVER}`)
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
vFace = position - uNose;
float over = covered(vFace, 0.004);
// The middle of the skull: what is stretched over a face is smoother than the face.
vec3 skull = vec3(0.0, 0.035, -0.125);
vec3 outward = normalize(vFace - skull);
objectNormal = normalize(mix(objectNormal, outward, 0.5 * over));`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
transformed += outward * 0.004 * over;
if (uMask == 2) {
  // Wool presses the hair flat.
  vec3 size = vec3(0.088, 0.125, 0.122);
  float away = length((vFace - skull) / size);
  float hair = max(
    smoothstep(0.065, 0.085, vFace.y),
    max(smoothstep(-0.09, -0.13, vFace.z), smoothstep(0.084, 0.092, abs(vFace.x))) * step(-0.06, vFace.y));
  if (away > 1.0) transformed = mix(transformed, uNose + skull + (vFace - skull) / away, hair);
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform vec3 uMaskColor;\nvarying vec3 vFace;\n${COVER}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float over = covered(vFace, 0.0008);
vec3 maskInk = uMaskColor;
if (uMask == 3) {
  // A wide red grin, and dark diamonds round the eyes.
  vec2 mouth = vec2(vFace.x / 0.046, (vFace.y + 0.040 - 14.0 * vFace.x * vFace.x) / 0.013);
  maskInk = mix(maskInk, vec3(0.45, 0.02, 0.02), smoothstep(1.06, 0.98, length(mouth)));
  vec2 gem = abs(vec2(abs(vFace.x) - 0.031, vFace.y - ${EYES_ABOVE_NOSE})) / vec2(0.022, 0.036);
  maskInk = mix(maskInk, vec3(0.02), smoothstep(1.04, 0.98, gem.x + gem.y));
}
diffuseColor.rgb = mix(diffuseColor.rgb, maskInk, over);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, over));',
      );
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
