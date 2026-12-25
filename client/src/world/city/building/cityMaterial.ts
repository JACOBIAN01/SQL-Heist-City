import { MeshStandardNodeMaterial, type Node, type UniformNode } from 'three/webgpu';
import {
  Fn,
  If,
  attribute,
  cameraViewMatrix,
  float,
  int,
  mix,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  texture as sample,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { obeyBlackout } from '../../../render/blackout';
import { alongWall } from '../../../render/roomBehindGlass';
import { hollows, letItRain } from '../../../render/wetGround';
import { SPECIAL, WIDEST_ROOM } from './CityGeometry';
import { roomSeen } from './rooms';
import type { SurfaceTextures } from './surfaces';

export interface CityMaterial {
  readonly material: MeshStandardNodeMaterial;
  /** 0 by day … 1 at night: how strongly lit rooms and lamps shine. */
  readonly nightGlow: UniformNode<'float', number>;
  /** Share of the rooms with a light on (see roomsAwake). */
  readonly awake: UniformNode<'float', number>;
}

/** How strongly a lit room shines at night. */
const ROOM_LIGHT = 0.55;
/** How much deeper than photographed the relief looks. */
const RELIEF = 1.35;

/**
 * Everything the city is built of (58.1): photographed brick, stone, metal and paving with their
 * relief, painted by the tint of each corner, dirty where rain runs and splashes; and glass with
 * rooms behind it.
 * Pattern: Flyweight — Why: one material for every house, roof and street, so a whole block of them
 * is one draw call.
 */
export function createCityMaterial({ colour, relief }: SurfaceTextures): CityMaterial {
  const material = new MeshStandardNodeMaterial({ name: 'city', metalness: 0 });
  const nightGlow = uniform(0);
  const awake = uniform(0.5);
  // Every corner of a triangle has the same layer; rounding guards against interpolation noise.
  const layer = varying(attribute<'float'>('_layer', 'float')).add(0.5).floor().toVar();
  const tint = varying(attribute<'vec4'>('_tint', 'vec4')).toVar();
  const window = layer.greaterThanEqual(SPECIAL.glass).toVar();
  const picture = layer.lessThan(SPECIAL.glow).toVar();
  const index = int(picture.select(layer, float(0))).toVar();
  const photo = sample(colour, uv()).depth(index).toVar();
  const detail = sample(relief, uv()).depth(index).toVar();

  // Weather: broad patches, and streaks that run down walls.
  const up = normalWorldGeometry.y;
  const level = smoothstep(0.6, 0.9, up.abs()).toVar();
  const along = positionWorld.dot(alongWall());
  const patch = sample(
    hollows(),
    mix(vec2(along, positionWorld.y).div(27), positionWorld.xz.div(33), level),
  ).r;
  const streak = sample(hollows(), vec2(along.div(5), positionWorld.y.div(70))).r;
  const weather = patch
    .sub(0.5)
    .mul(0.55)
    .add(streak.sub(0.5).mul(0.5).mul(level.oneMinus()))
    .add(1);
  const solid = photo.rgb.mul(tint.rgb).mul(weather).mul(tint.a);

  const seen = Fn(() => {
    const out = vec4(0).toVar();
    // Few pixels are windows: the walls do not pay for the rooms.
    If(window, () => {
      out.assign(
        roomSeen(
          {
            spot: uv(),
            width: tint.a.mul(WIDEST_ROOM),
            own: tint.r,
            taste: tint.g,
            office: tint.b,
          },
          awake,
        ),
      );
    });
    return out;
  })().toVar();

  // Mirror glass keeps some of the light for itself: that is what colours a tower.
  const open = layer.equal(SPECIAL.open).toVar();
  const mirror = layer.greaterThan(SPECIAL.glass).and(open.not()).toVar();
  const glass = layer
    .equal(SPECIAL.glassBlue)
    .select(
      vec3(0.25, 0.37, 0.48),
      layer
        .equal(SPECIAL.glassGreen)
        .select(
          vec3(0.21, 0.33, 0.29),
          layer.equal(SPECIAL.glassBronze).select(vec3(0.29, 0.21, 0.14), vec3(0.5, 0.53, 0.56)),
        ),
    );
  const blind = layer.equal(SPECIAL.blind).toVar();
  const glow = layer.equal(SPECIAL.glow).toVar();
  // Weights, not choices: three.js works a value out where it is first used, and what is first used
  // in one branch is missing in the others.
  const share = (is: Node<'bool'>) => is.select(float(1), float(0)).toVar();
  const [isWall, isMirror, isClear, isBlind, isGlow] = [
    share(picture),
    share(mirror),
    share(window.and(mirror.not())),
    share(blind),
    share(glow),
  ];
  material.colorNode = vec4(
    solid
      .mul(isWall)
      .add(glass.mul(isMirror))
      .add(seen.rgb.mul(isClear).mul(0.3))
      .add(tint.rgb.mul(isBlind.add(isGlow.mul(0.4)))),
    1,
  );
  material.metalnessNode = isMirror.mul(0.72).add(isBlind.mul(0.6));
  material.roughnessNode = mix(
    open.select(float(1), float(0.04)),
    detail.b.clamp(0.12, 1),
    isWall.add(isGlow),
  );
  material.emissiveNode = seen.rgb
    .mul(seen.w)
    .mul(nightGlow.mul(ROOM_LIGHT).add(0.05))
    .add(tint.rgb.mul(isGlow).mul(nightGlow).mul(2.2));

  // Relief: pictures lie with their top up on a wall, and north on the ground.
  const flat = up.abs().greaterThan(0.7);
  const right = flat.select(vec3(1, 0, 0), alongWall());
  const top = flat.select(vec3(0, 0, up.sign().negate()), vec3(0, 1, 0));
  const tip = detail.xy.mul(2).sub(1).mul(RELIEF).toVar();
  // No pane sits quite straight in its frame, so each mirrors a slightly different sky.
  const lean = tint.rg.sub(0.5).mul(isMirror.mul(0.01).add(0.012));
  const lies = tip
    .mul(isWall)
    .add(lean.mul(isMirror.add(isClear)))
    .toVar();
  material.normalNode = cameraViewMatrix
    .transformDirection(right.mul(lies.x).add(top.mul(lies.y)).add(normalWorldGeometry))
    .normalize() as Node<'vec3'>;
  letItRain(obeyBlackout(material));
  return { material, nightGlow, awake };
}
