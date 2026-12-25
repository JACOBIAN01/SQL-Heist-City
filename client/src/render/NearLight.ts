import {
  HalfFloatType,
  RedFormat,
  RenderTarget,
  Vector2,
  type PerspectiveCamera,
  type Texture,
} from 'three';
import {
  NodeMaterial,
  QuadMesh,
  RendererUtils,
  type Node,
  type PassNode,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  Fn,
  float,
  getNormalFromDepth,
  getViewPosition,
  luminance,
  mix,
  outputStruct,
  positionView,
  property,
  screenCoordinate,
  screenUV,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  velocity,
} from 'three/tsl';
import { mirrored } from './reflections';

/** Worked out at this share of the scene's width and height: the light in the shade is soft. */
const SCALE = 1 / 3;
/** Places looked at around each dot; what one frame misses the next ones fill in. */
const PLACES = 12;
/** Turns the places make around the dot. Shares no divisor with their number, so none line up. */
const TURNS = 5;
/** How far a thing darkens and colours what is near it (m). */
const REACH = 4;
/** On the screen no farther than this (share of its height), however near you are. */
const WIDEST = 0.35;
/** How strongly things near each other hide the sky from one another. */
const STRENGTH = 6;
/** The brightest a place counts, so that a lamp in view does not sparkle on the walls. */
const BRIGHTEST = 6;
/** Share of the newest frame in the result: less is smoother and slower to follow. */
const NEWEST = 0.1;
/** Depths this much apart (of the distance) are not the same surface. */
const SAME_SURFACE = 0.06;

/** From the scene's velocity (screen units) to a step on the picture. */
const TO_UV = vec2(0.5, -0.5);
/** Its types do not say that it is one. */
const motionNow = velocity as unknown as Node<'vec2'>;
/** The colour of what is farther than anything (m). */
const SKY_DISTANCE = 5000;

type Vec2 = Node<'vec2'>;
type RendererState = ReturnType<typeof RendererUtils.resetRendererState>;

/**
 * Light between things that are near each other (54.3): corners and the ground under a car are
 * darker, and a sunlit red wall tints the pavement. What hides part of the sky from a dot sends
 * its own colour instead. Worked out from the finished frame, small, and read by every material in
 * the next one, moved along with what it lies on.
 * Why inside the materials and not painted over the picture: only the light of the sky is held
 * back, never the sun's own, and no colours and normals of the whole screen need to be kept.
 */
export class NearLight {
  /** The finished frame, small: its colour, and how far away each dot is. */
  private readonly seen = target('colour', 'distance');
  private readonly raw = target('light');
  /** The newest result, and the same a frame later for the materials and for the next one. */
  private readonly now = target('light', 'distance');
  private readonly before = target('light', 'distance');
  private readonly passes: readonly (readonly [QuadMesh, RenderTarget])[];
  private readonly texel = uniform(new Vector2(1, 1));
  private readonly turn = uniform(0);
  /** {@link REACH} as a share of the screen's height, one metre away. */
  private readonly reach = uniform(1);
  private frame = 0;
  private state: RendererState | undefined;

  constructor(
    private readonly scenePass: PassNode,
    private readonly camera: PerspectiveCamera,
  ) {
    const [colour, distance] = this.seen.textures as [Texture, Texture];
    this.mirror = mirrored({ colour, distance }, motionNow.mul(TO_UV));
    this.passes = [
      [this.shrink(), this.seen],
      [this.gather(), this.raw],
      [this.smooth(), this.now],
    ];
  }

  /**
   * What the material being drawn gets: the light thrown on it (rgb), and how much of the sky it
   * sees (a).
   */
  readonly atFragment = Fn(() => {
    const at = screenUV.sub(motionNow.mul(TO_UV)).clamp(0, 1).toVar();
    const mine = positionView.z.negate();
    // The four dots around: if all lie on this surface their mean, else the one that lies nearest.
    const four = (texture(this.before.textures[1], at).gather() as unknown as Node<'vec4'>).toVar();
    const off = four.sub(mine).abs().div(mine).toVar();
    const corner = at.div(this.texel).sub(0.5).floor().add(0.5);
    const best = vec2(0, 1).toVar();
    const least = off.x.toVar();
    for (const [far, x, y] of [
      [off.y, 1, 1],
      [off.z, 1, 0],
      [off.w, 0, 0],
    ] as const) {
      best.assign(far.lessThan(least).select(vec2(x, y), best));
      least.assign(least.min(far));
    }
    const worst = off.x.max(off.y).max(off.z).max(off.w);
    const from = worst.lessThan(SAME_SURFACE).select(at, corner.add(best).mul(this.texel));
    return texture(this.before.textures[0], from, float(0));
  });

  /** What the material being drawn mirrors of the street around it (see {@link mirrored}). */
  readonly mirror: ReturnType<typeof mirrored>;

  /** How far away each dot of the last frame was (m), at {@link SCALE}. */
  get distances(): Texture {
    return this.seen.textures[1] as Texture;
  }

  /** After each frame: works out the light for the next. */
  update(renderer: WebGPURenderer): void {
    const { width, height } = this.scenePass.renderTarget;
    const [w, h] = [
      Math.max(1, Math.round(width * SCALE)),
      Math.max(1, Math.round(height * SCALE)),
    ];
    this.texel.value.set(1 / w, 1 / h);
    this.reach.value = (this.camera.projectionMatrix.elements[5] * REACH) / 2;
    this.turn.value = (this.frame++ % 8) / 8;
    this.state = RendererUtils.resetRendererState(renderer, this.state as RendererState);
    for (const [quad, to] of this.passes) {
      to.setSize(w, h);
      renderer.setRenderTarget(to);
      quad.render(renderer);
    }
    renderer.setRenderTarget(null);
    this.before.setSize(w, h);
    renderer.initRenderTarget(this.before);
    this.now.textures.forEach((t, i) =>
      renderer.copyTextureToTexture(t, this.before.textures[i] as typeof t),
    );
    RendererUtils.restoreRendererState(renderer, this.state);
  }

  private shrink(): QuadMesh {
    // Plain textures, not the pass's own nodes: those would draw the scene once more.
    const depth = texture(this.scenePass.getTexture('depth'));
    const colour = texture(this.scenePass.getTexture('output'));
    const toView = uniform(this.camera.projectionMatrixInverse);
    return quad('shrink', 2, ([colourOut, distanceOut]) => {
      const z = depth.sample(uv()).r.toVar();
      const c = colour.sample(uv()).rgb.toVar();
      const bright = luminance(c);
      colourOut.assign(vec4(c.mul(bright.max(BRIGHTEST).reciprocal().mul(BRIGHTEST)), 1));
      const distance = getViewPosition(uv(), z, toView).z.negate();
      distanceOut.assign(vec4(z.lessThan(1).select(distance, float(SKY_DISTANCE)), 0, 0, 1));
    });
  }

  private gather(): QuadMesh {
    const depth = this.scenePass.getTexture('depth');
    const toView = uniform(this.camera.projectionMatrixInverse);
    const [colours, distances] = this.seen.textures;
    /** The place seen at a dot, from the camera. */
    const place = (at: Vec2): Node<'vec3'> => {
      const ray = getViewPosition(at, float(0.5), toView);
      return ray.div(ray.z.negate()).mul(texture(distances, at, float(0)).r);
    };
    return quad('gather', 1, ([lightOut]) => {
      const here = place(uv()).toVar();
      const normal = getNormalFromDepth(uv(), depth as never, toView).toVar();
      const away = here.z.negate();
      // How large the reach is on the screen, here.
      const scale = this.reach.div(away).min(WIDEST);
      const aspect = this.texel.x.div(this.texel.y);
      // All sixteenths once in every 4 × 4 dots, which is what the next step takes the mean of.
      const dot = screenCoordinate.xy.floor().mod(4);
      const noise = dot.x.mul(7).add(dot.y.mul(4)).mod(16).div(16);
      const sum = vec4(0).toVar();
      for (let i = 0; i < PLACES; i++) {
        const along = noise.add(this.turn).fract().add(i).div(PLACES).toVar();
        const angle = along
          .mul(TURNS)
          .add(noise.add(this.turn))
          .mul(2 * Math.PI);
        // Closer together near the dot, where small gaps are.
        const step = vec2(angle.cos().mul(aspect), angle.sin()).mul(along.mul(along)).mul(scale);
        const at = uv().add(step).toVar();
        const to = place(at).sub(here).toVar();
        const length = to.length().max(0.001);
        const near = length.div(REACH).oneMinus().max(0);
        const faces = normal.dot(to.div(length)).sub(0.06).max(0);
        const inside = at.x.min(at.y).greaterThan(0).and(at.x.max(at.y).lessThan(1));
        const hidden = faces.mul(near).mul(inside.select(1, 0)).toVar();
        sum.addAssign(vec4(texture(colours, at, float(0)).rgb.mul(hidden), hidden));
      }
      const all = sum.a.mul(STRENGTH / PLACES);
      const share = all.min(0.95).div(sum.a.max(0.0001));
      const sky = away.greaterThan(SKY_DISTANCE / 2);
      lightOut.assign(
        sky.select(vec4(0, 0, 0, 1), vec4(sum.rgb.mul(share), all.min(0.95).oneMinus())),
      );
    });
  }

  /** The grain of one frame smoothed over its neighbours, then over the frames before. */
  private smooth(): QuadMesh {
    const motion = texture(this.scenePass.getTexture('velocity'));
    const raw = texture(this.raw.textures[0] as never);
    const distance = (at: Vec2) => texture(this.seen.textures[1], at, float(0)).r;
    return quad('smooth', 2, ([lightOut, distanceOut]) => {
      const at = uv();
      const mine = distance(at).toVar();
      const sum = vec4(0).toVar();
      const squares = vec4(0).toVar();
      const weight = float(0).toVar();
      // Four reads, each between four dots.
      for (const y of [-1.5, 0.5])
        for (const x of [-1.5, 0.5]) {
          const p = at.add(vec2(x, y).mul(this.texel)).toVar();
          const w = distance(p).sub(mine).abs().div(mine).lessThan(SAME_SURFACE).select(1, 0.001);
          const s = (raw.sample(p) as unknown as Node<'vec4'>).toVar();
          sum.addAssign(s.mul(w));
          squares.addAssign(s.mul(s).mul(w));
          weight.addAssign(w);
        }
      const mean = sum.div(weight).toVar();
      const spread = squares.div(weight).sub(mean.mul(mean)).max(0).sqrt();
      const was = at.sub(motion.sample(at).xy.mul(TO_UV)).toVar();
      const onScreen = was.x.min(was.y).greaterThan(0).and(was.x.max(was.y).lessThan(1));
      const wasAway = texture(this.before.textures[1], was).r;
      const same = wasAway
        .sub(mine)
        .abs()
        .div(mine)
        .lessThan(SAME_SURFACE * 2);
      const old = texture(this.before.textures[0], was).clamp(mean.sub(spread), mean.add(spread));
      lightOut.assign(mix(mean, old, onScreen.and(same).select(1 - NEWEST, 0)));
      distanceOut.assign(vec4(mine, 0, 0, 1));
    });
  }
}

type Out = ReturnType<typeof property<'vec4'>>;

/** One step of the work: a picture painted dot by dot, with `count` results per dot. */
function quad(name: string, count: number, paint: (out: [Out, Out]) => void): QuadMesh {
  const out = Array.from({ length: 2 }, () => property('vec4')) as [Out, Out];
  const material = new NodeMaterial();
  material.name = `NearLight.${name}`;
  material.colorNode = Fn(() => {
    paint(out);
    return vec4(vec3(0), 1);
  })();
  material.outputNode = outputStruct(...out.slice(0, count));
  return new QuadMesh(material);
}

function target(...names: string[]): RenderTarget {
  const t = new RenderTarget(1, 1, {
    count: names.length,
    depthBuffer: false,
    type: HalfFloatType,
  });
  t.textures.forEach((texture, i) => {
    texture.name = names[i] ?? '';
    if (texture.name === 'distance') texture.format = RedFormat;
  });
  return t;
}
