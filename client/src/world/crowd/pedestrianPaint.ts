import { type Texture } from 'three';
import type { Node } from 'three/webgpu';
import {
  attribute,
  color,
  float,
  mix,
  select,
  smoothstep,
  step,
  texture,
  uv,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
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
  /** One colour per person under each of these attribute names. */
  readonly attributes: readonly string[];
  colours(figure: Figure): readonly number[];
  /** What the shader paints a point with. `region` (float attribute) says what a vertex belongs to. */
  colour(): Node<'vec3'>;
}

const region = attribute<'float'>('region', 'float');
const own = (name: string) => attribute<'vec3'>(name, 'vec3');
const pick = (set: readonly number[], seed: number, salt: number) =>
  set[(seed * salt + (seed >> 3)) % set.length] as number;

/** Plain colours by region: 0 skin, 1 shirt, 2 trousers, 3 shoes, 4 hair. */
export class PaintedBody implements PedestrianPaint {
  readonly attributes = ['aSkin', 'aShirt', 'aTrousers', 'aHair'];

  colours({ seed, shirt }: Figure): readonly number[] {
    return [pick(SKINS, seed, 7), shirt, pick(TROUSERS, seed, 5), pick(HAIR, seed, 3)];
  }

  colour(): Node<'vec3'> {
    const part = select(
      region.lessThan(0.5),
      own('aSkin'),
      select(
        region.lessThan(1.5),
        own('aShirt'),
        select(
          region.lessThan(2.5),
          own('aTrousers'),
          select(region.lessThan(3.5), color(SHOES) as unknown as Node<'vec3'>, own('aHair')),
        ),
      ),
    );
    return varying(part);
  }
}

/**
 * Photographed clothes and faces. Head and body keep their own textures, chosen in the shader: still
 * one draw call. Top and trousers are dyed per person, so that two of the same body are not twins, and the top has the
 * colour of the plain figure they are from afar.
 */
export class RealClothes implements PedestrianPaint {
  readonly attributes = ['aTop', 'aLegs'];

  constructor(
    private readonly head: Texture,
    private readonly body: Texture,
  ) {}

  colours({ seed, shirt }: Figure): readonly number[] {
    return [shirt, pick(TROUSERS, seed, 3)];
  }

  colour(): Node<'vec3'> {
    const isHead = varying(select(region.lessThan(0.5), float(1), float(0)));
    const dye = varying(
      select(
        region.greaterThan(2.5),
        vec4(own('aLegs'), 1),
        select(region.greaterThan(0.5).and(region.lessThan(1.5)), vec4(own('aTop'), 1), vec4(0)),
      ),
    );
    // Both are read everywhere: a texture read inside a branch has no mip level to go by.
    const face = texture(this.head, uv()).rgb;
    const cloth = texture(this.body, uv()).rgb;
    // Folds and seams show through as light and dark; bare skin takes no dye. It is reddish, but
    // unlike red cloth it has clearly more green than blue.
    const light = cloth.dot(vec3(0.3, 0.6, 0.1));
    const reddish = cloth.r.sub(cloth.b);
    const bare = smoothstep(0.35, 0.6, reddish.div(cloth.r.max(0.001)))
      .mul(step(0.05, cloth.r))
      .mul(smoothstep(0.1, 0.25, cloth.g.sub(cloth.b).div(reddish.max(0.001))));
    const dyed = dye.rgb.mul(light.mul(1.6).add(0.12));
    return select(
      isHead.greaterThan(0.5),
      face,
      mix(cloth, dyed, dye.a.mul(bare.oneMinus()).mul(DYE)),
    );
  }
}
