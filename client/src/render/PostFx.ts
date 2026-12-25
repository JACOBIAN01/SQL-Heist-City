import { NormalBlending, type PerspectiveCamera, type Scene, type Texture } from 'three';
import {
  BlendMode,
  RenderPipeline,
  type Node,
  type PassNode,
  type WebGPURenderer,
} from 'three/webgpu';
import { mrt, output, pass, uniform, vec4, velocity } from 'three/tsl';
import { dof } from 'three/examples/jsm/tsl/display/DepthOfFieldNode.js';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { NearLight } from './NearLight';
import { PictureLook, type Look } from './PictureLook';
import { sharpened } from './Sharpen';
import { SunRays } from './SunRays';
import type { SunShadows } from './SunShadows';
import { withClouds } from './sky/Clouds';
import { skyEnvironment, type Lit } from './skyLight';
import { Upscaler } from './Upscaler';
import { biasFor, setMipBias } from './mipBias';

/** Only light brighter than this blooms: the sun, lit windows at night, muzzle flashes. Sunlit sand and marble do not. */
const BLOOM_THRESHOLD = 1.6;
const BLOOM_RADIUS = 0.45;
const BLOOM_DAY = 0.2;
const BLOOM_NIGHT = 0.8;
/** Bloom is soft anyway: it is blurred at this share of the screen's width and height. */
const BLOOM_SCALE = 0.25;

/** How deep the sharp part is (m, as a share of how far away it is) and how wide the blur gets, at full blur. */
const SHARP_DEPTH = 1.1;
const WIDEST_BLUR = 5;

/** Bloom strength for a night factor (0 day … 1 night): stronger after dark, when the windows glow. */
export function bloomStrength(night: number): number {
  const n = Math.min(1, Math.max(0, night));
  return BLOOM_DAY + (BLOOM_NIGHT - BLOOM_DAY) * n;
}

/**
 * What happens between the scene and the screen (Phase 53.5): the scene is drawn with fewer pixels
 * than the screen has, the upscaler makes a sharp picture of it from this frame and the ones
 * before, and what shines gets its glow.
 * Pattern: Pipes and Filters — Why: each effect reads the picture before it and hands on its own,
 * so one can be added or left out without touching the render loop.
 */
export class PostFx {
  private readonly pipeline: RenderPipeline | undefined;
  private readonly scenePass: PassNode | undefined;
  private readonly glow: ReturnType<typeof bloom> | undefined;
  private readonly near: NearLight | undefined;
  private scaleNow = 1;
  private readonly look = new PictureLook();
  private readonly focus = { distance: uniform(5), depth: uniform(5), blur: uniform(0) };
  /** The finished picture, with what is out of focus sharp or blurred. */
  private readonly finished: ((blurred: boolean) => Node<'vec4'>) | undefined;
  private blurred = false;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
    /** Without them the scene goes straight to the screen. */
    effects: boolean,
    /** The sun's shadows, for its rays in the air. */
    shadows?: SunShadows,
  ) {
    if (!effects) return;
    this.scenePass = pass(scene, camera, { samples: 0 });
    // What is see-through covers the motion behind it only as far as it covers the picture.
    const motion = mrt({
      output,
      velocity: vec4(velocity as unknown as Node<'vec2'>, 0, output.a),
    });
    motion.setBlendMode('velocity', new BlendMode(NormalBlending));
    this.scenePass.setMRT(motion);
    const near = (this.near = new NearLight(this.scenePass, camera));
    (scene as Lit).environmentNode = skyEnvironment({
      light: () => near.atFragment(),
      mirror: (direction, blur) => near.mirror(direction, blur),
      sky: (colour, direction) => withClouds(colour, direction),
    });
    const sharp = new Upscaler(
      this.scenePass.getTextureNode('output'),
      this.scenePass.getTextureNode('depth'),
      this.scenePass.getTextureNode('velocity'),
      camera,
    ).getTextureNode();
    const glow = (this.glow = bloom(sharp, BLOOM_DAY, BLOOM_RADIUS, BLOOM_THRESHOLD));
    glow.setResolutionScale(BLOOM_SCALE);
    const rays = shadows && new SunRays(this.scenePass, camera, shadows);
    const develop = (picture: unknown): Node<'vec4'> => {
      const shining = glow.add(picture as Node<'vec4'>) as unknown as Node<'vec4'>;
      return this.look.over(rays ? rays.over(shining) : shining);
    };
    const { distance, depth, blur } = this.focus;
    const far = this.scenePass.getViewZNode();
    // Made only when a photo first asks for it: it takes textures of its own.
    let soft: Node<'vec4'> | undefined;
    const plain = develop(sharpened(sharp as never));
    this.finished = (blurred) =>
      blurred ? (soft ??= develop(dof(sharp, far, distance, depth, blur))) : plain;
    this.pipeline = new RenderPipeline(renderer, plain);
  }

  get effects(): boolean {
    return this.pipeline !== undefined;
  }

  /** How far away each dot of the last frame was (m); undefined without effects. */
  get distances(): Texture | undefined {
    return this.near?.distances;
  }

  /** How many of the screen's pixels the scene is drawn with, per side (0 to 1). */
  get scale(): number {
    return this.scaleNow;
  }

  setScale(scale: number): void {
    this.scaleNow = this.scenePass ? scale : 1;
    this.scenePass?.setResolutionScale(this.scaleNow);
    setMipBias(this.scenePass ? biasFor(this.scaleNow) : 0);
  }

  setNight(night: number): void {
    if (this.glow) this.glow.strength.value = bloomStrength(night);
  }

  setLook(look: Look): void {
    this.look.set(look);
  }

  /** Blurs (0 to 1) what is nearer or farther than `distance` metres; undefined: all is sharp. */
  setFocus(focus: { distance: number; blur: number } | undefined): void {
    if (!this.pipeline || !this.finished) return;
    if (focus) {
      this.focus.distance.value = focus.distance;
      this.focus.depth.value = Math.max(0.8, focus.distance * SHARP_DEPTH);
      this.focus.blur.value = focus.blur * WIDEST_BLUR;
    }
    const blurred = focus !== undefined && focus.blur > 0;
    if (blurred === this.blurred) return;
    this.blurred = blurred;
    this.pipeline.outputNode = this.finished(blurred);
    this.pipeline.needsUpdate = true;
  }

  render(): void {
    if (this.pipeline) {
      this.pipeline.render();
      this.near?.update(this.renderer);
    } else this.renderer.render(this.scene, this.camera);
  }
}
