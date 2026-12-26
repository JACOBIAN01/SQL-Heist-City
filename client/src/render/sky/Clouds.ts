import type { Data3DTexture } from 'three';
import {
  DataTexture,
  HalfFloatType,
  LinearFilter,
  RenderTarget,
  Vector2,
  Vector3,
  type Texture,
} from 'three';
import {
  NodeMaterial,
  QuadMesh,
  RendererUtils,
  type Node,
  type TextureNode,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  Break,
  Fn,
  If,
  Loop,
  exp,
  float,
  mix,
  screenCoordinate,
  smoothstep,
  texture,
  texture3D,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { cloudNoiseTexture } from './cloudNoise';
import { SKY } from '../skyLight';

/** The picture of the whole sky the clouds are drawn into, and how many frames one takes. */
const MAP_SIZE = 1536;
const FRAMES = 48;
/** While nobody is looking (the loading screen) it may go faster. */
const HURRY = 6;
/** Where the clouds are (m), and how round the world is: it brings them down to the horizon. */
const BOTTOM = 1000;
const TOP = 2700;
const PLANET = 600_000;
const STEPS = 26;
/** How much of a cloud light gets through: the share taken away per metre of the thickest. */
const THICKNESS = 0.0085;
/** Metres in one repeat of the noise: for whole clouds, their edges, and fair or grey regions. */
const SHAPE = 1 / 5200;
const EDGE = 1 / 1050;
const REGION = 1 / 23_000;
/** The wind up there (m/s): clouds cross the sky in some minutes. */
const WIND = new Vector2(9, 4);

/** A sky without clouds, until there are some and where there never will be. */
const none = (): DataTexture => {
  const t = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  t.needsUpdate = true;
  return t;
};

/**
 * The clouds as everything that shows the sky reads them: the dome, windows, puddles.
 * Each picture holds sunlight (r), light from the sky (g) and how much is hidden (a).
 */
const now = {
  older: texture(none()),
  newer: texture(none()),
  /** From the older to the newer picture. */
  blend: uniform(0),
  /** 0 without clouds in this browser. */
  there: uniform(0),
  /** How much of the sky is covered, 0 to 1. */
  cover: uniform(0.35),
  drift: uniform(new Vector2()),
  toLight: uniform(new Vector3(0, 1, 0)),
  /** A flash of lightning inside them, 0 to 1. */
  flash: uniform(0),
};
export const CLOUDS = now;

/** Where a direction is in the picture: the whole half-globe over you, flattened to a disc. */
const place = (dir: Node<'vec3'>): Node<'vec2'> =>
  dir.xz
    .div(dir.xz.length().max(1e-5))
    .mul(dir.y.clamp(0, 1).oneMinus().sqrt())
    .mul(0.496)
    .add(0.5);

/** Lays the clouds over the colour of the sky in a direction. */
export const withClouds = Fn(([sky, dir]: [Node<'vec3'>, Node<'vec3'>]) => {
  const at = place(dir);
  const seen = mix(
    (now.older as TextureNode).sample(at).level(float(0)),
    (now.newer as TextureNode).sample(at).level(float(0)),
    now.blend,
  ).toVar();
  const { night, glow, zenith, horizon } = SKY;
  // By night the moon lights them a little, and the city from below.
  const sun = glow.mul(mix(3.1, 0.055, night));
  // Under a closed sky the clouds are the light: brighter than the streets, not darker.
  const closed = smoothstep(0.5, 0.95, now.cover).mul(night.oneMinus());
  const shade = mix(horizon, zenith, 0.35)
    .mul(mix(1.25, 0.9, night))
    .mul(closed.mul(0.75).add(1));
  const town = vec3(0.05, 0.034, 0.022).mul(night);
  const flash = vec3(0.75, 0.82, 1).mul(now.flash).mul(1.6);
  const colour = sun.mul(seen.r).add(shade.add(town).add(flash).mul(seen.g));
  // Far clouds melt into the haze over the horizon.
  const far = smoothstep(0.015, 0.2, dir.y);
  const hidden = seen.a.mul(far).mul(now.there);
  return mix(sky, colour.div(seen.a.max(0.02)), hidden);
});

let noise: Data3DTexture | undefined;
const stuff = (): Data3DTexture => (noise ??= cloudNoiseTexture());

/** How much cloud there is at a place in the noise (one repeat is 1 wide), 0 to 1: fog is made of it too. */
export const cloudStuff = (at: Node<'vec3'>): Node<'float'> =>
  texture3D(stuff(), at).level(float(0)).r;

/** How dense the clouds are at a place (m, y up), 0 to 1; `fine` with their frayed edges. */
function density(p: Node<'vec3'>, fine: boolean): Node<'float'> {
  const high = p.y.sub(BOTTOM).div(TOP - BOTTOM);
  // Flat below, round above.
  const profile = smoothstep(0, 0.09, high).mul(smoothstep(0.35, 1, high).oneMinus());
  const q = p.add(vec3(now.drift.x, 0, now.drift.y)).toVar();
  const region = texture3D(stuff(), vec3(q.x, 0, q.z).mul(REGION)).level(float(0)).r;
  const shape = texture3D(stuff(), q.mul(vec3(SHAPE, SHAPE * 1.35, SHAPE))).level(float(0)).r;
  // Most of the noise lies between 0.05 and 0.65: more cover lets more of it be cloud.
  const from = mix(0.62, 0.1, now.cover).add(region.sub(0.3).mul(mix(0.38, 0.06, now.cover)));
  const body = shape.mul(profile.mul(0.45).add(0.55)).sub(from).div(0.2).clamp(0, 1).mul(profile);
  if (!fine) return body;
  const edge = texture3D(stuff(), q.mul(EDGE)).level(float(0)).g;
  return body.sub(body.oneMinus().mul(edge).mul(0.62)).max(0);
}

/** Light that a cloud throws on, by the angle to the sun: most of it straight on, a silver rim. */
const phase = (cos: Node<'float'>): Node<'float'> => {
  const lobe = (g: number) =>
    float((1 - g * g) / (4 * Math.PI)).div(
      cos
        .mul(-2 * g)
        .add(1 + g * g)
        .pow(1.5),
    );
  return lobe(0.72).mul(0.6).add(lobe(-0.18).mul(0.75)).add(0.05);
};

const march = Fn(() => {
  const c = uv().sub(0.5).div(0.496).toVar();
  const r2 = c.dot(c).toVar();
  const out = vec4(0).toVar();
  If(r2.lessThan(1), () => {
    const y = r2.oneMinus().toVar();
    const dir = vec3(c.div(r2.sqrt().max(1e-5)).mul(y.mul(y).oneMinus().sqrt()), y).xzy.toVar();
    /** How far along the look a height is, on a round world. */
    const until = (height: number) => {
      const b = dir.y.mul(PLANET);
      return b
        .mul(b)
        .add(height * height + 2 * PLANET * height)
        .sqrt()
        .sub(b);
    };
    const start = until(BOTTOM).toVar();
    const step = until(TOP).sub(start).min(9000).div(STEPS).toVar();
    // Every dot starts a little further than its neighbour, or the steps show as rings.
    const jitter = screenCoordinate.x
      .mul(0.06711056)
      .add(screenCoordinate.y.mul(0.00583715))
      .fract()
      .mul(52.9829189)
      .fract();
    const clear = float(1).toVar();
    const lit = phase(dir.dot(now.toLight)).toVar();
    Loop(STEPS, ({ i }) => {
      const s = start.add(step.mul(float(i).add(jitter)));
      // The world falls away under a far cloud.
      const flat = dir.mul(s);
      const p = vec3(flat.x, flat.y.add(s.mul(s).div(2 * PLANET)), flat.z).toVar();
      const d = density(p, true).toVar();
      If(d.greaterThan(0.004), () => {
        const above = float(0).toVar();
        for (const [at, long] of [
          [60, 120],
          [230, 230],
          [600, 480],
        ] as const)
          above.addAssign(density(p.add(now.toLight.mul(at)), false).mul(long));
        const deep = above.mul(THICKNESS);
        // Light also reaches in sideways, off other drops: the second part.
        const sun = exp(deep.negate())
          .mul(0.8)
          .add(exp(deep.mul(-0.22)).mul(0.28));
        const taken = exp(d.mul(step).mul(-THICKNESS)).oneMinus();
        const high = p.y
          .sub(BOTTOM)
          .div(TOP - BOTTOM)
          .clamp(0, 1);
        const share = clear.mul(taken).toVar();
        out.x.addAssign(share.mul(sun).mul(lit));
        out.y.addAssign(share.mul(high.mul(0.75).add(0.3)));
        clear.mulAssign(taken.oneMinus());
      });
      If(clear.lessThan(0.02), () => {
        Break();
      });
    });
    out.w.assign(clear.oneMinus());
  });
  return out;
});

/**
 * How much of the sun a place on the ground gets between the clouds, 0.25 to 1. Looks up along the
 * light into the same clouds the sky shows.
 */
export const cloudShade = Fn(([ground]: [Node<'vec3'>]) => {
  const { toLight, there } = now;
  const middle = BOTTOM + (TOP - BOTTOM) * 0.28;
  const up = ground.add(toLight.mul(float(middle).sub(ground.y).div(toLight.y.max(0.2))));
  const d = density(vec3(up.x, middle, up.z), false);
  return d.smoothstep(0.02, 0.8).mul(0.75).mul(there).oneMinus();
});

let state: ReturnType<typeof RendererUtils.resetRendererState>;

/**
 * Clouds with depth, lit by the sun (Phase 56). They are drawn into a picture of the whole sky, a
 * strip of it each frame, and the sky blends from one finished picture to the next.
 * Why: a cloud needs some hundred looks into it for each dot. For every dot of every frame that
 * is a third of all the time there is; clouds move so slowly that a new picture now and then does.
 */
export class Clouds {
  private readonly targets = [0, 1, 2, 3].map(
    () =>
      new RenderTarget(MAP_SIZE, MAP_SIZE, {
        type: HalfFloatType,
        depthBuffer: false,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
      }),
  );
  private readonly quad: QuadMesh;
  private readonly smooth: QuadMesh;
  private readonly rough = texture(none());
  private strip = 0;
  private done = 0;
  private asked = false;

  constructor(
    /** Shaders of passes that are not made yet. */
    private readonly passesLeft: () => number = () => 0,
  ) {
    const material = new NodeMaterial();
    material.name = 'clouds';
    material.fragmentNode = march();
    this.quad = new QuadMesh(material);
    // Four reads, each between four dots, take the grain of the steps out of a finished picture.
    const soft = new NodeMaterial();
    soft.name = 'clouds-smooth';
    const read = (x: number, y: number) =>
      (this.rough as TextureNode<'vec4'>)
        .sample(uv().add(vec2(x, y).div(MAP_SIZE)))
        .level(float(0));
    soft.fragmentNode = read(-1, -1).add(read(1, -1)).add(read(-1, 1)).add(read(1, 1)).div(4);
    this.smooth = new QuadMesh(soft);
  }

  /** True when the sky has its clouds. */
  get ready(): boolean {
    return this.done >= 1;
  }

  /** Once a frame, before the picture is drawn. `cover` is 0 to 1; `hurry` on a loading screen. */
  update(
    renderer: WebGPURenderer,
    cover: number,
    toLight: Vector3,
    seconds: number,
    hurry: boolean,
  ): void {
    now.drift.value.addScaledVector(WIND, seconds);
    if (!this.ready && !this.prepared(renderer)) return;
    const last = this.strip === 0;
    if (last) {
      // One picture shows one moment, or its strips would not fit together.
      now.cover.value = cover;
      now.toLight.value.copy(toLight);
    }
    const target = this.targets[2] as RenderTarget;
    const strips = hurry ? HURRY : 1;
    const high = MAP_SIZE / FRAMES;
    target.scissor.set(0, this.strip * high, MAP_SIZE, high * strips);
    state = RendererUtils.resetRendererState(renderer, state);
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    // Why on the renderer: three.js takes the strip from the target but overlooks the target's own
    // `scissorTest`, and the whole sky would be drawn every frame.
    renderer.setScissorTest(true);
    this.quad.render(renderer);
    renderer.setRenderTarget(null);
    RendererUtils.restoreRendererState(renderer, state);
    this.strip += strips;
    now.blend.value = Math.min(1, this.strip / FRAMES);
    if (this.strip >= FRAMES) this.turn(renderer);
  }

  /**
   * Asks for both shaders once and says when they are there. Why: a pass whose shader is not ready
   * draws nothing but still clears its picture, and an empty picture is a black sky.
   */
  private prepared(renderer: WebGPURenderer): boolean {
    if (this.asked) return this.passesLeft() === 0;
    this.asked = true;
    state = RendererUtils.resetRendererState(renderer, state);
    for (const [target, quad] of [
      [this.targets[2], this.quad],
      [this.targets[3], this.smooth],
    ] as const) {
      renderer.setRenderTarget(target as RenderTarget);
      quad.render(renderer);
    }
    renderer.setRenderTarget(null);
    RendererUtils.restoreRendererState(renderer, state);
    return false;
  }

  /** The picture just finished becomes the one the sky moves toward. */
  private turn(renderer: WebGPURenderer): void {
    this.strip = 0;
    this.done++;
    const [older, newer, raw, drawn] = this.targets as [
      RenderTarget,
      RenderTarget,
      RenderTarget,
      RenderTarget,
    ];
    this.rough.value = raw.texture;
    state = RendererUtils.resetRendererState(renderer, state);
    renderer.setRenderTarget(drawn);
    this.smooth.render(renderer);
    renderer.setRenderTarget(null);
    RendererUtils.restoreRendererState(renderer, state);
    this.targets.splice(0, 4, newer, drawn, raw, older);
    const show = (node: unknown, t: Texture) => ((node as TextureNode).value = t);
    show(now.older, (this.done === 1 ? drawn : newer).texture);
    show(now.newer, drawn.texture);
    now.blend.value = 0;
    now.there.value = 1;
  }

  dispose(): void {
    for (const t of this.targets) t.dispose();
  }
}

/** How much of the sky is covered: some white clouds on a fine day, all of it in a storm. */
export function coverIn(weather: { readonly rain: number; readonly fog: number }): number {
  return Math.min(1, 0.34 + 0.55 * Math.max(weather.rain, weather.fog * 0.6) + 0.1 * weather.rain);
}
