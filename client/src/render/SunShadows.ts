import {
  Matrix4,
  Object3D,
  Vector3,
  type DirectionalLight,
  type DirectionalLightShadow,
  type Material,
} from 'three';
import { ShadowBaseNode, type Node, type NodeBuilder } from 'three/webgpu';
import { indoors } from './rooms';
import { cloudShade } from './sky/Clouds';
import { Fn, If, float, lightShadowMatrix, positionWorld, shadow, vec4 } from 'three/tsl';

/** Things on this layer are drawn only into shadow maps: the plain blocks that stand in for buildings. */
export const SHADOW_ONLY_LAYER = 1;

export interface ShadowRange {
  /** How far around you it reaches (m). */
  readonly radius: number;
  /** Drawn again every so many frames. */
  readonly every: number;
  /** Only buildings: at this distance nobody sees whose shadow is missing. */
  readonly blocksOnly?: boolean;
}

/**
 * Crisp at your feet, good across the street, there at all down to the end of it. The first two take
 * turns: a shadow that lags by one frame is not seen, and drawing both at once is.
 */
export const SHADOW_RANGES: readonly ShadowRange[] = [
  { radius: 14, every: 2 },
  { radius: 60, every: 2 },
  { radius: 320, every: 12, blocksOnly: true },
];

const MAP_SIZE = 2048;
/** The tallest thing that can throw a shadow into a range from outside it (m). */
const TALLEST = 160;
/** From this share of a range outwards it blends into the next one. */
const BLEND_FROM = 0.86;
/** Moved this share of its radius since it was drawn, a range is drawn again at once. */
const STALE = 0.06;

const toLight = new Matrix4();
const fromLight = new Matrix4();
const ORIGIN = new Vector3();
const UP = new Vector3(0, 1, 0);

/** Stands where one range's camera is; not a light itself, so it lights nothing. */
class RangeLight extends Object3D {
  readonly isDirectionalLight = true;
  readonly target = new Object3D();
  shadow!: DirectionalLightShadow;

  constructor(
    readonly range: ShadowRange,
    sun: DirectionalLight,
  ) {
    super();
    this.name = `sun within ${range.radius} m`;
    this.castShadow = true;
    const s = (this.shadow = sun.shadow.clone());
    const { camera } = s;
    camera.left = camera.bottom = -range.radius;
    camera.right = camera.top = range.radius;
    camera.near = 1;
    camera.far = 2 * (range.radius + TALLEST);
    camera.updateProjectionMatrix();
    if (range.blocksOnly) camera.layers.set(SHADOW_ONLY_LAYER);
    else camera.layers.enable(SHADOW_ONLY_LAYER);
    s.mapSize.set(MAP_SIZE, MAP_SIZE);
    // Both grow with the size of a texel, so that no range shows stripes on what it lights.
    const texel = (2 * range.radius) / MAP_SIZE;
    s.normalBias = 0.01 + 1.5 * texel;
    s.bias = -(0.01 + texel) / camera.far;
    s.autoUpdate = false;
    s.needsUpdate = true;
  }
}

/**
 * Lets the material of a shadow map keep its version. Why: three.js lends it the `alphaTest` of each
 * thing it draws, and going from leaves to a wall counts as a change of the material. Everything
 * that throws a shadow is then checked for a new shader, 1.5 ms a frame in a crowd. Nothing here
 * takes up or drops its cut-outs once it is drawn, so there is never one to find.
 */
export function keepVersion(material: Material): void {
  const { alphaTest: value } = material;
  Object.defineProperty(material, 'alphaTest', { value, writable: true, enumerable: true });
}

/**
 * The sun's shadows in ranges around you, each with a shadow map of its own (54.2).
 * Pattern: Composite — Why: to the light it is one shadow; that it is several maps, and that the
 * far one is drawn only now and then, stays in here.
 * Around you and not, as is usual, fitted to what the camera sees: turning your head then changes
 * nothing, so the far ranges can be left as they are for several frames.
 */
export class SunShadows extends ShadowBaseNode {
  readonly ranges: readonly RangeLight[];
  private readonly nodes: readonly Node<'float'>[];
  private readonly drawnAt: Vector3[];
  private readonly drawnFrom: Vector3[];
  private frame = 0;

  constructor(
    private readonly sun: DirectionalLight,
    ranges: readonly ShadowRange[] = SHADOW_RANGES,
  ) {
    super(sun);
    this.ranges = ranges.map((r) => new RangeLight(r, sun));
    this.nodes = this.ranges.map(
      (l) => shadow(l as unknown as DirectionalLight, l.shadow) as unknown as Node<'float'>,
    );
    for (const n of this.nodes)
      keepVersion((n as unknown as { getShadowMaterial(): Material }).getShadowMaterial());
    this.drawnAt = ranges.map(() => new Vector3(Infinity, 0, 0));
    this.drawnFrom = ranges.map(() => new Vector3());
    for (const l of this.ranges) sun.add(l, l.target);
    // The ranges are placed in the world, not relative to the sun.
    for (const l of this.ranges) l.matrixWorldAutoUpdate = l.target.matrixWorldAutoUpdate = false;
  }

  /** Call every frame: the shadows are around `centre`, thrown away from the light's direction. */
  follow(centre: Vector3, direction: Vector3): void {
    this.frame++;
    // The axes of the shadow maps; positions are rounded to whole texels along them, or edges crawl.
    fromLight.lookAt(direction, ORIGIN, UP);
    toLight.copy(fromLight).invert();
    for (const [i, light] of this.ranges.entries()) {
      const { radius, every } = light.range;
      const at = this.drawnAt[i] as Vector3;
      const from = this.drawnFrom[i] as Vector3;
      const moved = !(at.distanceTo(centre) < radius * STALE);
      const turned = from.distanceToSquared(direction) > 1e-5;
      if (!moved && !turned && this.frame % every !== i % every) continue;
      at.copy(centre);
      from.copy(direction);
      const texel = (2 * radius) / MAP_SIZE;
      const p = light.position.copy(centre).applyMatrix4(toLight);
      p.x = Math.round(p.x / texel) * texel;
      p.y = Math.round(p.y / texel) * texel;
      p.applyMatrix4(fromLight);
      light.target.position.copy(p);
      p.addScaledVector(direction, radius + TALLEST);
      for (const o of [light, light.target]) {
        o.updateMatrix();
        o.matrixWorld.copy(o.matrix);
      }
      light.shadow.needsUpdate = true;
    }
  }

  /** Nothing to do itself: its ranges each draw their own map. */
  override updateBefore(): undefined {}

  override setup(builder: NodeBuilder): Node {
    const { nodes, ranges } = this;
    return Fn(() => {
      (this as unknown as { setupShadowPosition(b: NodeBuilder): void }).setupShadowPosition(
        builder,
      );
      // No sun in a room: its windows are pictures, and a shadow map would leak along the walls.
      const outdoors = indoors().oneMinus().toVar();
      const lit = float(1).toVar();
      /** What the nearer ranges leave for the farther ones to say. */
      const left = outdoors.greaterThan(0).select(float(1), float(0)).toVar();
      for (const [i, light] of ranges.entries()) {
        const uv = lightShadowMatrix(light as unknown as DirectionalLight).mul(
          vec4(positionWorld, 1),
        ).xy;
        const fromCentre = uv.sub(0.5).abs().mul(2);
        const inside = fromCentre.x.max(fromCentre.y).smoothstep(BLEND_FROM, 1).oneMinus();
        If(left.greaterThan(0.001).and(inside.greaterThan(0)), () => {
          const shade = (nodes[i] as Node<'float'>).oneMinus();
          lit.subAssign(shade.mul(left).mul(inside));
          left.mulAssign(inside.oneMinus());
        });
      }
      // And the shadows of the clouds, drifting over the city.
      return lit.mul(outdoors).mul(cloudShade(positionWorld));
    })() as unknown as Node;
  }

  override dispose(): void {
    for (const l of this.ranges) this.sun.remove(l, l.target);
    super.dispose();
  }
}
