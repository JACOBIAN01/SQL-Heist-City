import type { Node } from 'three/webgpu';
import {
  Fn,
  float,
  hash,
  luminance,
  max,
  mix,
  screenSize,
  screenUV,
  smoothstep,
  time,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';

/** How a picture is developed. */
export interface Look {
  /** Colour: 0 is black and white, 1 as it is. */
  readonly colour: number;
  /** 1 as it is; more makes light lighter and dark darker. */
  readonly contrast: number;
  /** What red, green and blue are multiplied by. */
  readonly tint: readonly [number, number, number];
  /** Darker corners and grain of film, 0 to 1. */
  readonly corners: number;
  readonly grain: number;
}

/** How the game always looks: corners a shade darker, as through any lens. */
export const PLAIN: Look = { colour: 1, contrast: 1, tint: [1, 1, 1], corners: 0.14, grain: 0 };

/** Mid-grey, round which contrast turns, in scene light. */
const GREY = 0.18;

/**
 * The last thing done to a picture of the game: colour, contrast, corners and grain.
 * Why uniforms: changing a look must not cost a new shader in the middle of play.
 */
export class PictureLook {
  private readonly colour = uniform(PLAIN.colour);
  private readonly contrast = uniform(PLAIN.contrast);
  private readonly red = uniform(1);
  private readonly green = uniform(1);
  private readonly blue = uniform(1);
  private readonly corners = uniform(PLAIN.corners);
  private readonly grain = uniform(PLAIN.grain);

  set(look: Look): void {
    this.colour.value = look.colour;
    this.contrast.value = look.contrast;
    [this.red.value, this.green.value, this.blue.value] = look.tint;
    this.corners.value = look.corners;
    this.grain.value = look.grain;
  }

  over(picture: Node<'vec4'>): Node<'vec4'> {
    return Fn(() => {
      const seen = max(picture.rgb, vec3(0)).toVar();
      const toned = mix(vec3(luminance(seen)), seen, this.colour).mul(
        vec3(this.red, this.green, this.blue),
      );
      const harder = max(toned, vec3(0)).div(GREY).pow(vec3(this.contrast)).mul(GREY);
      const out = screenUV.sub(0.5).mul(2).length();
      const lit = mix(float(1), smoothstep(1.75, 0.45, out), this.corners);
      const dot = screenUV.mul(screenSize).floor();
      const speck = hash(dot.x.add(dot.y.mul(4099)).add(time.mul(60).floor().mul(977))).sub(0.5);
      return vec4(harder.mul(lit).mul(speck.mul(this.grain).add(1)), 1);
    })() as unknown as Node<'vec4'>;
  }
}
