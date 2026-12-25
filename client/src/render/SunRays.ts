import {
  HalfFloatType,
  Matrix4,
  RenderTarget,
  Vector2,
  Vector3,
  type DirectionalLight,
  type PerspectiveCamera,
} from 'three';
import {
  NodeMaterial,
  NodeUpdateType,
  QuadMesh,
  RendererUtils,
  TempNode,
  type Node,
  type NodeBuilder,
  type NodeFrame,
  type PassNode,
} from 'three/webgpu';
import {
  Fn,
  If,
  float,
  getViewPosition,
  lightShadowMatrix,
  passTexture,
  screenCoordinate,
  texture,
  uniform,
  uv,
  vec2,
  vec4,
} from 'three/tsl';
import { SKY } from './skyLight';
import type { SunShadows } from './SunShadows';

/** Worked out at this share of the scene's width and height. */
const SCALE = 1 / 3;
/** Places looked at along each line of sight, and how far it is followed (m). */
const STEPS = 16;
const REACH = 170;
/** How much light the air scatters towards you: looking into the sun, and away from it. */
const TOWARDS = 0.4;
const AWAY = 0.03;
/** How much darker the haze is where the sun does not reach it, looking towards the sun. */
const SHADE = 0.75;
/** Depths this much apart (of the distance) are not the same thing. */
const SAME = 0.1;

let state: ReturnType<typeof RendererUtils.resetRendererState>;

/**
 * Shafts of sunlight in the air (54.5): along each line of sight, how much of the air the sun
 * reaches. It shines where the light comes in between buildings and is darker behind a tower: the
 * haze itself is coloured as if the sun reached all of it, so both are needed to see a shaft.
 * Reads the sun's shadow maps as they are, so it draws nothing again.
 */
export class SunRays extends TempNode<'vec4'> {
  private readonly to = new RenderTarget(1, 1, {
    depthBuffer: false,
    type: HalfFloatType,
  });
  private readonly quad = new QuadMesh(new NodeMaterial());
  private readonly picture = passTexture(this as never, this.to.texture);
  private readonly texel = uniform(new Vector2(1, 1));
  private readonly eye = uniform(new Vector3());
  private readonly toWorld = uniform(new Matrix4());

  constructor(
    private readonly scenePass: PassNode,
    private readonly camera: PerspectiveCamera,
    private readonly shadows: SunShadows,
  ) {
    super('vec4');
    (this as unknown as { updateBeforeType: string }).updateBeforeType = NodeUpdateType.FRAME;
    this.to.texture.name = 'SunRays';
  }

  override updateBefore({ renderer }: NodeFrame): undefined {
    if (!renderer) return;
    const { width, height } = this.scenePass.renderTarget;
    this.to.setSize(
      Math.max(1, Math.round(width * SCALE)),
      Math.max(1, Math.round(height * SCALE)),
    );
    this.texel.value.set(1 / this.to.width, 1 / this.to.height);
    this.eye.value.setFromMatrixPosition(this.camera.matrixWorld);
    this.toWorld.value.copy(this.camera.matrixWorld);
    state = RendererUtils.resetRendererState(renderer, state);
    renderer.setRenderTarget(this.to);
    this.quad.render(renderer);
    RendererUtils.restoreRendererState(renderer, state);
  }

  override setup(_builder: NodeBuilder): Node {
    const material = this.quad.material as NodeMaterial;
    material.name = 'SunRays';
    material.fragmentNode = this.march();
    material.needsUpdate = true;
    return this.picture as unknown as Node;
  }

  /** The finished picture with the light and the shade in the air in front of it. */
  over(picture: Node<'vec4'>): Node<'vec4'> {
    const toView = uniform(this.camera.projectionMatrixInverse);
    const depth = this.scenePass.getTextureNode('depth');
    return Fn(() => {
      const at = uv();
      const mine = getViewPosition(at, depth.sample(at).r, toView).z.negate().toVar();
      const air = vec2(0).toVar();
      const weight = float(0.0001).toVar();
      // The grain of the march repeats every 4 × 4 dots: four reads between four each have none.
      for (const y of [-1.5, 0.5])
        for (const x of [-1.5, 0.5]) {
          const p = at.add(vec2(x, y).mul(this.texel));
          const s = (this.picture.sample(p) as unknown as Node<'vec4'>).toVar();
          const w = s.y.sub(mine).abs().div(mine.min(s.y)).lessThan(SAME).select(float(1), 0.02);
          air.addAssign(s.xz.mul(w));
          weight.addAssign(w);
        }
      air.divAssign(weight);
      const day = SKY.night.mul(0.9).oneMinus();
      const light = SKY.glow.mul(air.x).mul(day);
      return vec4(picture.rgb.mul(air.y.mul(day).oneMinus()).add(light), picture.a);
    })();
  }

  private march(): Node<'vec4'> {
    const toView = uniform(this.camera.projectionMatrixInverse);
    const depth = texture(this.scenePass.getTexture('depth'));
    const [, street, city] = this.shadows.ranges;
    if (!street || !city) throw new Error('sun rays need the sun’s far shadows');
    /** Whether the sun reaches a place: 1 or 0. */
    const reached = (place: Node<'vec3'>): Node<'float'> => {
      const lit = float(1).toVar();
      const see = (light: typeof street, otherwise: () => void) => {
        const at = lightShadowMatrix(light as unknown as DirectionalLight)
          .mul(vec4(place, 1))
          .xyz.toVar();
        const off = at.xy.sub(0.5).abs();
        If(off.x.max(off.y).lessThan(0.49), () => {
          const map = light.shadow.map?.depthTexture;
          if (map)
            lit.assign(
              texture(map as never, vec2(at.x, at.y.oneMinus()), float(0)).compare(at.z).r,
            );
        }).Else(otherwise);
      };
      see(street, () => see(city, () => undefined));
      return lit;
    };
    return Fn(() => {
      const z = depth.sample(uv()).r;
      const seen = getViewPosition(uv(), z, toView).toVar();
      const away = seen.length().toVar();
      const ray = this.toWorld.mul(vec4(seen.div(away), 0)).xyz.toVar();
      const longest = away.min(REACH);
      const dot = screenCoordinate.xy.floor().mod(4);
      const noise = dot.x.mul(7).add(dot.y.mul(4)).mod(16).div(16).toVar();
      const sum = float(0).toVar();
      const before = float(0).toVar();
      for (let i = 0; i < STEPS; i++) {
        const share = noise.add(i).div(STEPS);
        // Closer together near you, where a shaft is widest on the screen.
        const along = share.pow(1.5).mul(longest).toVar();
        sum.addAssign(reached(this.eye.add(ray.mul(along))).mul(along.sub(before)));
        before.assign(along);
      }
      const facing = ray.dot(SKY.sunDirection).max(0).toVar();
      const lit = sum.div(REACH).mul(facing.pow(8).mul(TOWARDS).add(AWAY));
      const shade = longest.sub(sum).max(0).div(REACH).mul(facing.pow(3)).mul(SHADE);
      return vec4(lit, seen.z.negate(), shade, 1);
    })();
  }

  override dispose(): void {
    super.dispose();
    this.to.dispose();
    (this.quad.material as NodeMaterial).dispose();
  }
}
