import { Texture, Vector2, type Matrix4, type PerspectiveCamera, type RenderTarget } from 'three';
import {
  NodeMaterial,
  QuadMesh,
  RendererUtils,
  type Node,
  type NodeBuilder,
  type NodeFrame,
  type TextureNode,
  type UniformNode,
  type Renderer,
} from 'three/webgpu';
import {
  Fn,
  If,
  exp,
  float,
  ivec2,
  max,
  mix,
  texture,
  textureSize,
  uv,
  vec2,
  vec4,
} from 'three/tsl';
import TAAUNode from 'three/examples/jsm/tsl/display/TAAUNode.js';
import {
  clipAABB,
  flickerReduction,
  samplePreviousDepth,
} from 'three/examples/jsm/tsl/utils/TAAUtils.js';

/** How much of a dot is this frame's when a drawn dot lies right on it; the rest is what was there. */
const THIS_FRAME = 0.08;
/** The least, for a dot between the drawn ones. */
const LEAST = 0.015;
/** How far a drawn dot's colour reaches, as a bell: bigger is narrower. */
const REACH = 2.29;

const size = new Vector2();
const quad = new QuadMesh(new NodeMaterial());
let state: ReturnType<typeof RendererUtils.resetRendererState>;

function paint(renderer: Renderer, material: NodeMaterial, to: RenderTarget): void {
  renderer.setRenderTarget(to);
  quad.material = material;
  quad.name = material.name;
  quad.render(renderer);
  renderer.setRenderTarget(null);
}

/** What three.js's upscaler keeps to itself. */
interface Inside {
  readonly _jitterOffset: Node<'vec2'>;
  readonly _cameraNearFar: UniformNode<'vec2', Vector2>;
  readonly _previousDepthNode: TextureNode;
  readonly _previousDepthRenderTarget: RenderTarget;
  readonly _previousCameraProjectionMatrixInverse: UniformNode<'mat4', Matrix4>;
  readonly _previousCameraWorldMatrix: UniformNode<'mat4', Matrix4>;
  readonly _cameraWorldMatrix: UniformNode<'mat4', Matrix4>;
  readonly _cameraWorldMatrixInverse: UniformNode<'mat4', Matrix4>;
  readonly _cameraProjectionMatrixInverse: UniformNode<'mat4', Matrix4>;
  readonly _textureNode: TextureNode;
  readonly _seedMaterial: NodeMaterial;
  _historyRenderTarget: RenderTarget;
  _resolveRenderTarget: RenderTarget;
  _needsPostProcessingSync: boolean;
  readonly _resolveMaterial: NodeMaterial & {
    colorNode: Node | null;
    outputNode: Node | null;
  };
}

/**
 * What was at `at` in the last picture, by a curve through sixteen dots (Catmull-Rom, in five
 * reads). Why not a plain read: that mixes four dots, and doing so again every frame is what made
 * the picture soft as soon as the camera moved.
 */
function lastPicture(picture: TextureNode, at: Node<'vec2'>, size: Node<'vec2'>): Node<'vec4'> {
  const place = at.mul(size).toVar();
  const middle = place.sub(0.5).floor().add(0.5).toVar();
  const f = place.sub(middle).toVar();
  const w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)).toVar();
  const w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1).toVar();
  const w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5)).toVar();
  const w3 = f.mul(f).mul(f.mul(0.5).sub(0.5)).toVar();
  const w12 = w1.add(w2).toVar();
  const [first, both, last] = [
    middle.sub(1).div(size).toVar(),
    middle.add(w2.div(w12)).div(size).toVar(),
    middle.add(2).div(size).toVar(),
  ];
  const read = (x: Node<'float'>, y: Node<'float'>, weight: Node<'float'>): Node<'vec4'> =>
    vec4(picture.sample(vec2(x, y)).rgb, 1).mul(weight) as unknown as Node<'vec4'>;
  const sum = read(both.x, both.y, w12.x.mul(w12.y))
    .add(read(both.x, first.y, w12.x.mul(w0.y)))
    .add(read(first.x, both.y, w0.x.mul(w12.y)))
    .add(read(last.x, both.y, w3.x.mul(w12.y)))
    .add(read(both.x, last.y, w12.x.mul(w3.y)))
    .toVar();
  return vec4(max(sum.rgb.div(sum.a), 0), 1) as unknown as Node<'vec4'>;
}

/**
 * Makes a full picture out of small ones: each frame is drawn half a dot aside from the last, and
 * what they show adds up. The bookkeeping is three.js's TAAUNode; how a dot is worked out is ours:
 *  - the last picture is read with a curve, so it stays sharp while the camera moves;
 *  - a frame counts for a dot only as far as one of its drawn dots lies near it, so fine detail is
 *    gathered over frames instead of being smeared over the gaps;
 *  - this picture and the last one change places each frame. Why: three.js copies the one into the
 *    other, all of the finished picture's dots, and keeps a second texture that nobody reads.
 */
export class Upscaler extends TAAUNode {
  /** The last picture, as the shader reads it. */
  private readonly last = texture(new Texture());

  constructor(...args: ConstructorParameters<typeof TAAUNode>) {
    super(...args);
    const inside = this as unknown as Inside;
    inside._historyRenderTarget.dispose();
    inside._historyRenderTarget = inside._resolveRenderTarget.clone();
    // Why: three.js tells two textures in one place apart by their version alone. With the same one it
    // would go on reading the first, and nothing would ever add up.
    inside._historyRenderTarget.texture.needsUpdate = true;
    this.last.value = inside._historyRenderTarget.texture;
  }

  /** Three.js's own, but for the end: the pictures change places. */
  override updateBefore({ renderer }: NodeFrame): undefined {
    if (!renderer) return;
    const inside = this as unknown as Inside;
    const camera = this.camera as PerspectiveCamera;
    inside._previousCameraWorldMatrix.value.copy(inside._cameraWorldMatrix.value);
    inside._previousCameraProjectionMatrixInverse.value.copy(
      inside._cameraProjectionMatrixInverse.value,
    );
    inside._cameraNearFar.value.set(camera.near, camera.far);
    inside._cameraWorldMatrix.value.copy(camera.matrixWorld);
    inside._cameraWorldMatrixInverse.value.copy(camera.matrixWorldInverse);
    inside._cameraProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse);

    const { width, height } = renderer.getDrawingBufferSize(size);
    state = RendererUtils.resetRendererState(renderer, state);
    const { _historyRenderTarget: before } = inside;
    const fresh = before.width !== width || before.height !== height;
    this.setSize(width, height);
    if (fresh) {
      renderer.initRenderTarget(before);
      renderer.initRenderTarget(inside._resolveRenderTarget);
      // Nothing to go on from: this frame, enlarged.
      paint(renderer, inside._seedMaterial, before);
    }
    if (inside._needsPostProcessingSync) {
      const { width: w, height: h } = this.beautyNode.value.image as {
        width: number;
        height: number;
      };
      this.setViewOffset(w, h);
      inside._needsPostProcessingSync = false;
    }
    this.last.value = before.texture;
    paint(renderer, inside._resolveMaterial, inside._resolveRenderTarget);
    inside._textureNode.value = inside._resolveRenderTarget.texture;
    inside._historyRenderTarget = inside._resolveRenderTarget;
    inside._resolveRenderTarget = before;
    this.keepDepth(renderer, inside);
    RendererUtils.restoreRendererState(renderer, state);
  }

  private keepDepth(renderer: Renderer, inside: Inside): void {
    const depth = this.depthNode.value as Texture;
    const { width, height } = (depth.image ?? {}) as { width?: number; height?: number };
    if (!width || !height) return;
    const kept = inside._previousDepthRenderTarget;
    if (kept.width !== width || kept.height !== height) {
      kept.setSize(width, height);
      renderer.initRenderTarget(kept);
    }
    const to = kept.depthTexture as Texture;
    renderer.copyTextureToTexture(depth, to);
    inside._previousDepthNode.value = to;
  }

  override setup(builder: NodeBuilder): Node {
    const made = super.setup(builder) as Node;
    const inside = this as unknown as Inside;
    inside._resolveMaterial.colorNode = this.resolve(inside);
    inside._resolveMaterial.outputNode = null;
    return made;
  }

  private resolve(inside: Inside): Node<'vec4'> {
    const history = this.last;
    const jitter = inside._jitterOffset;
    return Fn(() => {
      const here = uv();
      const drawn = vec2(textureSize(this.beautyNode) as unknown as Node<'ivec2'>).toVar();
      const size = vec2(textureSize(history) as unknown as Node<'ivec2'>).toVar();
      const place = here.mul(drawn).toVar();
      const nearest = place.sub(jitter.add(0.5)).round().toVar();
      const tap = ivec2(nearest).toVar();

      // What moves is judged by whatever is in front at an edge.
      const depthAt = (x: number, y: number) =>
        (this.depthNode.load(tap.add(ivec2(x, y))) as unknown as Node<'vec4'>).r;
      const close = depthAt(0, 0).toVar();
      const far = close.toVar();
      const closeAt = tap.toVar();
      for (const [x, y] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        const depth = depthAt(x, y).toVar();
        If(depth.lessThan(close), () => {
          close.assign(depth);
          closeAt.assign(tap.add(ivec2(x, y)));
        });
        far.assign(max(far, depth));
      }
      const moved = (this.velocityNode.load(closeAt) as unknown as Node<'vec4'>).xy.mul(
        vec2(0.5, -0.5),
      );
      const before = here.sub(moved).toVar();
      const depthBefore = samplePreviousDepth(
        inside._previousDepthNode,
        before,
        inside._previousCameraProjectionMatrixInverse,
        inside._previousCameraWorldMatrix,
        inside._cameraWorldMatrixInverse,
        inside._cameraNearFar,
        this.camera,
      );
      const uncovered = close.sub(depthBefore).greaterThan(this.depthThreshold);
      const atEdge = far.sub(close).greaterThan(this.edgeDepthDiff);
      const inPicture = before.greaterThanEqual(0).all().and(before.lessThanEqual(1).all());
      const known = inPicture.and(atEdge.or(uncovered.not()));

      // The narrow bell is as wide as a dot of the finished picture, the wide one as a drawn dot.
      const narrow = size.x.div(drawn.x).pow(2).mul(-REACH).toVar();
      const fine = vec4(0).toVar();
      const coarse = vec4(0).toVar();
      const sum = vec4(0).toVar();
      const squares = vec4(0).toVar();
      const best = float(0).toVar();
      for (let y = -1; y <= 1; y++) {
        for (let x = -1; x <= 1; x++) {
          const off = place.sub(nearest.add(vec2(x, y)).add(jitter.add(0.5)));
          const far2 = off.dot(off).toVar();
          const colour = max(
            (this.beautyNode.load(tap.add(ivec2(x, y))) as unknown as Node<'vec4'>).rgb,
            0,
          ).toVar();
          const w = exp(far2.mul(narrow)).toVar();
          fine.addAssign(vec4(colour, 1).mul(w));
          coarse.addAssign(vec4(colour, 1).mul(exp(far2.mul(-REACH))));
          best.assign(max(best, w));
          sum.addAssign(vec4(colour, 1));
          squares.addAssign(vec4(colour.mul(colour), 1));
        }
      }
      const rough = coarse.div(coarse.a).toVar();
      const now = mix(rough, fine.div(max(fine.a, 1e-5)), best.smoothstep(0.02, 0.2)).toVar();

      const pace = moved.mul(drawn).length().div(this.maxVelocityLength).saturate().toVar();
      const mean = sum.div(9).toVar();
      const spread = squares
        .div(9)
        .sub(mean.mul(mean))
        .max(0)
        .sqrt()
        .mul(mix(0.75, 1.25, pace.oneMinus().pow(2)));
      const [least, most] = [mean.sub(spread).toVar(), mean.add(spread).toVar()];
      const old = clipAABB(
        vec4(mean.rgb, 1) as unknown as Node<'vec4'>,
        lastPicture(history as never, before as never, size as never),
        vec4(least.rgb, 1) as unknown as Node<'vec4'>,
        vec4(most.rgb, 1) as unknown as Node<'vec4'>,
      );
      const share = mix(LEAST, THIS_FRAME, best).add(pace).saturate();
      return known.select(
        flickerReduction(now as never, old, share as unknown as Node<'float'>),
        rough,
      );
    })() as unknown as Node<'vec4'>;
  }
}
