import { Vector4, type Material } from 'three';

/**
 * A power cut (45.3): every lamp, lit window and screen inside a circle goes dark for a while.
 * One uniform shared by every material that shines, so it costs nothing per lamp and no draw call.
 * x and y hold the middle (world x, z), z the radius (m), w how dark it is, 0 to 1.
 */
const uniform = { value: new Vector4(0, 0, 1, 0) };
/** How long the lamps flicker before they give up, and while they come back (s). */
const FLICKER = 0.5;
/** Not pitch black: there is a fight going on in there. */
const DARK = 0.92;

/** Makes what a material gives off obey the power cut. Call it after the material's own shader hook. */
export function obeyBlackout<M extends Material>(material: M): M {
  const before = material.onBeforeCompile.bind(material);
  const ownKey = Object.hasOwn(material, 'customProgramCacheKey')
    ? material.customProgramCacheKey.bind(material)
    : () => before.toString();
  material.customProgramCacheKey = () => `${ownKey()}|blackout`;
  const unlit = 'isMeshBasicMaterial' in material;
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uBlackout = uniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBlackoutAt;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 blackoutAt = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          blackoutAt = instanceMatrix * blackoutAt;
        #endif
        vBlackoutAt = (modelMatrix * blackoutAt).xz;`,
      );
    const lit =
      '(1.0 - uBlackout.w * (1.0 - smoothstep(uBlackout.z * 0.8, uBlackout.z, distance(vBlackoutAt, uBlackout.xy))))';
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec4 uBlackout;\nvarying vec2 vBlackoutAt;',
      )
      .replace(
        unlit ? '#include <opaque_fragment>' : '#include <lights_fragment_begin>',
        unlit
          ? `diffuseColor.a *= ${lit};\n#include <opaque_fragment>`
          : `totalEmissiveRadiance *= ${lit};\n#include <lights_fragment_begin>`,
      );
  };
  return material;
}

/** The one power cut the city can have at a time; a new one replaces the old. */
export class Blackout {
  private left = 0;
  private lasts = 0;

  constructor(
    private readonly calm: () => boolean = () => false,
    private readonly at: Vector4 = uniform.value,
  ) {}

  cut(x: number, z: number, radius: number, seconds: number): void {
    this.at.set(x, z, radius, 0);
    this.left = this.lasts = seconds;
  }

  get dark(): number {
    return this.at.w;
  }

  update(dtSeconds: number): void {
    if (this.lasts === 0) return;
    this.left = Math.max(0, this.left - dtSeconds);
    const gone = this.lasts - this.left;
    const edge = Math.min(gone, this.left);
    if (this.left === 0) this.at.w = this.lasts = 0;
    else if (edge >= FLICKER) this.at.w = DARK;
    // With "less motion" on it fades instead of flickering.
    else if (this.calm()) this.at.w = (DARK * edge) / FLICKER;
    else this.at.w = Math.floor(edge / 0.17) % 2 === 0 ? 0.85 : 0.2;
  }
}
