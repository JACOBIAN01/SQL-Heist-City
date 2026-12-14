import { Color, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import type { Figure } from './PedestrianMesh';

const SKINS = [0xf0c8a4, 0xd9a27a, 0xb07a52, 0x8a5a3a, 0x5e3b26];
const TROUSERS = [0x2c3e50, 0x3b3b40, 0x5b4a3a, 0x1f2a44, 0x6b6f76];
const HAIR = [0x1b1410, 0x3a2616, 0x6b4423, 0x9a9a9a, 0x2a1c14];
const SHOES = 0x1d1d20;
/** How much of the dye shows in somebody's own clothes. */
const DYE = 0.55;

/**
 * How the people of one build get their colours: what each of them carries, and what the shader
 * makes of it.
 * Pattern: Strategy — Why: painted bodies and people in real clothes are placed, animated and
 * counted the same way; only this differs, so {@link PedestrianMesh} need not know which it draws.
 */
export interface PedestrianPaint {
  /** Tells compiled programs apart. */
  readonly key: string;
  /** One colour per person under each of these attribute names. */
  readonly attributes: readonly string[];
  colours(figure: Figure): readonly number[];
  /** Adds its part to the pedestrian shader. `region` (float attribute) says what a vertex belongs to. */
  patch(shader: WebGLProgramParametersWithUniforms): void;
}

const pick = (set: readonly number[], seed: number, salt: number) =>
  set[(seed * salt + (seed >> 3)) % set.length] as number;

/** Plain colours by region: 0 skin, 1 shirt, 2 trousers, 3 shoes, 4 hair. */
export class PaintedBody implements PedestrianPaint {
  readonly key = 'painted';
  readonly attributes = ['aSkin', 'aShirt', 'aTrousers', 'aHair'];

  colours({ seed, shirt }: Figure): readonly number[] {
    return [pick(SKINS, seed, 7), shirt, pick(TROUSERS, seed, 5), pick(HAIR, seed, 3)];
  }

  patch(shader: WebGLProgramParametersWithUniforms): void {
    shader.uniforms.uShoes = { value: new Color(SHOES) };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uShoes;
attribute vec3 aSkin;
attribute vec3 aShirt;
attribute vec3 aTrousers;
attribute vec3 aHair;
varying vec3 vPart;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
vPart = region < 0.5 ? aSkin : region < 1.5 ? aShirt : region < 2.5 ? aTrousers : region < 3.5 ? uShoes : aHair;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPart;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= vPart;',
      );
  }
}

/** What a vertex of a dressed person belongs to. */
export const DRESSED = { head: 0, top: 1, asIs: 2, legs: 3 } as const;

/**
 * Photographed clothes and faces. Head and body keep their own textures, chosen in the shader: still
 * one draw call. Top and trousers are dyed per person, so that two of the same body are not twins, and the top has the
 * colour of the plain figure they are from afar.
 */
export class RealClothes implements PedestrianPaint {
  readonly key = 'dressed';
  readonly attributes = ['aTop', 'aLegs'];

  constructor(
    private readonly head: Texture,
    private readonly body: Texture,
  ) {}

  colours({ seed, shirt }: Figure): readonly number[] {
    return [shirt, pick(TROUSERS, seed, 3)];
  }

  patch(shader: WebGLProgramParametersWithUniforms): void {
    shader.uniforms.uHead = { value: this.head };
    shader.uniforms.uBody = { value: this.body };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 aTop;
attribute vec3 aLegs;
varying vec4 vDye;
varying vec2 vCloth;
varying float vHead;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
vCloth = uv;
vHead = region < 0.5 ? 1.0 : 0.0;
vDye = region > 2.5 ? vec4(aLegs, 1.0) : region > 0.5 && region < 1.5 ? vec4(aTop, 1.0) : vec4(0.0);`,
      );
    // Both are read everywhere: a texture read inside a branch has no mip level to go by.
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uHead;
uniform sampler2D uBody;
varying vec4 vDye;
varying vec2 vCloth;
varying float vHead;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 face = texture2D(uHead, vCloth).rgb;
vec3 cloth = texture2D(uBody, vCloth).rgb;
// Folds and seams show through as light and dark; bare skin takes no dye. It is reddish, but unlike red
// cloth it has clearly more green than blue.
float light = dot(cloth, vec3(0.3, 0.6, 0.1));
float bare = smoothstep(0.35, 0.6, (cloth.r - cloth.b) / max(cloth.r, 0.001)) * step(0.05, cloth.r);
bare *= smoothstep(0.1, 0.25, (cloth.g - cloth.b) / max(cloth.r - cloth.b, 0.001));
vec3 dyed = vDye.rgb * (0.12 + 1.6 * light);
cloth = mix(cloth, dyed, vDye.a * (1.0 - bare) * float(${DYE}));
diffuseColor.rgb *= vHead > 0.5 ? face : cloth;`,
      );
  }
}
