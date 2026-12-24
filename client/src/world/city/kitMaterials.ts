import { obeyBlackout } from '../../render/blackout';
import { letItRain } from '../../render/wetGround';
import {
  DataArrayTexture,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three';
import { MeshStandardNodeMaterial, type Node, type UniformNode } from 'three/webgpu';
import {
  Fn,
  If,
  attribute,
  bool,
  dFdx,
  dFdy,
  texture as sample,
  uniform,
  uniformArray,
  uv,
  varying,
  vec4,
} from 'three/tsl';
import { roomsAwake, windowRoom, type RoomLayers } from './windowRooms';

export interface KitMaterials {
  /** Every opaque piece: one texture array, the layer chosen per vertex. */
  readonly opaque: MeshStandardNodeMaterial;
  /** How strongly lit windows glow: 0 by day, 1 at night (see setNightGlow). */
  readonly nightGlow: UniformNode<'float', number>;
  /** Share of the rooms with a light on (see roomsAwake). */
  readonly awake: UniformNode<'float', number>;
  /** Road markings: see-through between the paint, drawn just above the asphalt. */
  readonly decal: MeshStandardNodeMaterial;
}

/** How rough each kind of surface is; the rest are {@link ROUGH}. A window shows its room through glass. */
const ROUGHNESS: Readonly<Record<string, number>> = {
  interior1: 0.06,
  interior2: 0.06,
  interiorDark: 0.06,
  marble: 0.3,
  metal: 0.4,
  trimDark: 0.5,
  trimGreen: 0.5,
};
const ROUGH = 0.85;
/** How strongly a lit room shines at night. */
const ROOM_LIGHT = 1.15;

/** The roughness of each layer, by its name in the kit's file. */
export const layerRoughness = (layers: readonly string[]): number[] =>
  layers.map((name) => ROUGHNESS[name] ?? ROUGH);

/**
 * Wraps the decoded layer strip (layers stacked top to bottom, RGBA) as a
 * texture array. Each layer tiles on its own, so there is no atlas bleeding.
 */
export function layersTexture(
  pixels: Uint8Array | Uint8ClampedArray,
  size: number,
  count: number,
): DataArrayTexture {
  if (pixels.length !== size * size * 4 * count)
    throw new Error(`layer strip is ${pixels.length} bytes, expected ${size}x${size}x4x${count}`);
  const texture = new DataArrayTexture(
    new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.length),
    size,
    size,
    count,
  );
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Pattern: Flyweight — Why: two materials shared by every building, street and
 * chunk; a chunk merges its pieces per material, so a whole city block costs
 * two draw calls however many pieces it has.
 */
export function createKitMaterials(
  layers: DataArrayTexture,
  decals: Texture,
  rooms?: RoomLayers,
  roughness: readonly number[] = [],
): KitMaterials {
  const opaque = new MeshStandardNodeMaterial({ name: 'kit', roughness: ROUGH, metalness: 0 });
  const nightGlow = uniform(0);
  const awake = uniform(0.5);
  applyLayerSampling(opaque, layers, rooms, { nightGlow, awake }, roughness);
  letItRain(obeyBlackout(opaque));
  decals.colorSpace = SRGBColorSpace;
  decals.flipY = false; // glTF UV convention
  decals.wrapS = decals.wrapT = RepeatWrapping;
  const decal = new MeshStandardNodeMaterial({
    name: 'decal',
    map: decals,
    // Blended, not cut out: far away a line grows faint instead of breaking into dots.
    transparent: true,
    depthWrite: false,
    roughness: 0.9,
    metalness: 0,
    // Markings sit 2 cm over the road; the offset keeps them from flickering far away.
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  decal.colorNode = sample(decals, uv());
  // Paint sits a little higher than the road: less water stands on it.
  letItRain(decal, 0.8);
  return { opaque, decal, nightGlow, awake };
}

/** Lit windows glow at night: 0 (day) to 1 (night); how many are lit goes by the hour. */
export function setNightGlow(
  materials: Pick<KitMaterials, 'nightGlow' | 'awake'>,
  night: number,
  hour: number,
): void {
  materials.awake.value = roomsAwake(hour);
  materials.nightGlow.value = Math.min(1, Math.max(0, night));
}

/**
 * Samples the texture array at (uv, layer) instead of a plain map. Where that is a window, it
 * shows a room (see windowRoom) that glows by `nightGlow`.
 */
function applyLayerSampling(
  material: MeshStandardNodeMaterial,
  layers: DataArrayTexture,
  rooms: RoomLayers | undefined,
  { nightGlow, awake }: Pick<KitMaterials, 'nightGlow' | 'awake'>,
  roughness: readonly number[],
): void {
  // Every vertex of a triangle has the same layer; rounding guards against interpolation noise.
  const layer = varying(attribute<'float'>('_layer', 'float')).add(0.5).floor();
  const colour = sample(layers, uv()).depth(layer.toInt());
  material.colorNode = colour;
  if (roughness.length)
    material.roughnessNode = uniformArray<'float'>([...roughness], 'float').element(layer.toInt());
  if (!rooms) return;
  const window = [...rooms.lit, rooms.dark].reduce<Node<'bool'>>(
    (any, l) => any.or(layer.equal(l)),
    bool(false),
  );
  const seen = Fn(() => {
    const steps = { x: dFdx(uv()).toVar(), y: dFdy(uv()).toVar() };
    const out = vec4(0).toVar();
    // Few pixels are windows: the walls do not pay for the rooms.
    If(window, () => {
      out.assign(windowRoom(layers, rooms, awake, steps));
    });
    return out;
  })().toVar();
  // By day a room is dim beside the street, and the glass mirrors the sky over it.
  material.colorNode = window.select(vec4(seen.rgb.mul(0.3), 1), colour);
  material.emissiveNode = seen.rgb.mul(seen.w).mul(nightGlow.mul(ROOM_LIGHT).add(0.05));
}
