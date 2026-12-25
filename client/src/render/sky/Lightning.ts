import { BufferAttribute, BufferGeometry, Mesh, type Vector3 } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { DoubleSide } from 'three';
import { uniform, vec3 } from 'three/tsl';
import { noMotion } from '../noMotion';

/** At most one stroke in this many milliseconds, and how often there is one. */
const EVERY = 9000;
const CHANCE = 0.6;
/** Rain harder than this brings lightning. */
const STORM = 0.8;
/** Strokes this near and this far away (m). */
const NEAR = 500;
const FAR = 3200;
const SOUND = 340;
/** The bolt is drawn this far away (m), inside what the camera sees, and this high. */
const DRAWN_AT = 1000;
const HIGH = 900;
const STEPS = 40;
const TWIGS = 11;
const TWIG_STEPS = 8;
/** How long you see it (ms). */
const SEEN = 420;

export interface Stroke {
  /** When (ms), which way (rad) and how far off (m). */
  readonly at: number;
  readonly angle: number;
  readonly distance: number;
}

const chance = (slot: number, salt: number): number => {
  const s = Math.sin(slot * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The stroke of the time around `ms`, if there is one. The same for everyone in a match. */
export function strokeIn(ms: number): Stroke | undefined {
  const slot = Math.floor(ms / EVERY);
  if (chance(slot, 1) > CHANCE) return undefined;
  return {
    at: slot * EVERY + chance(slot, 2) * (EVERY - SEEN),
    angle: chance(slot, 3) * Math.PI * 2,
    distance: NEAR + chance(slot, 4) ** 1.4 * (FAR - NEAR),
  };
}

/**
 * How bright the sky is `ms` after a stroke began, 0 to 1: one flash and a weaker second one.
 * Two in half a second, then nothing for seconds: far below what can harm anybody (WCAG 2.3.1).
 */
export function flashAt(ms: number): number {
  if (ms < 0 || ms > SEEN) return 0;
  const first = Math.min(1, ms / 25) * Math.exp(-ms / 70);
  const second = ms > 180 ? 0.55 * Math.min(1, (ms - 180) / 25) * Math.exp(-(ms - 180) / 80) : 0;
  return Math.min(1, 1.3 * Math.max(first, second));
}

/** Lightning in a storm: the flash over the city, the bolt itself, and the thunder after it. */
export class Lightning {
  readonly bolt: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  private readonly glow = uniform(0);
  private readonly positions = new Float32Array((STEPS + TWIGS * TWIG_STEPS) * 6 * 3);
  private last = -1;
  private thunderAt = Infinity;
  private volume = 0;
  private angle = 0;

  constructor(private readonly thunder: (volume: number, near: boolean) => void) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    const material = new MeshBasicNodeMaterial({
      name: 'lightning',
      transparent: true,
      depthWrite: false,
      fog: false,
      side: DoubleSide,
    });
    material.colorNode = vec3(0.75, 0.82, 1).mul(this.glow);
    material.opacityNode = this.glow.min(1);
    material.mrtNode = noMotion();
    this.bolt = new Mesh(geometry, material);
    this.bolt.name = 'lightning';
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;
  }

  /**
   * How bright it flashes now, 0 to 1. `ms` is the match's clock; `calm` for players who asked
   * for less motion: they get a soft glow and no bolt.
   */
  update(ms: number, rain: number, eye: Vector3, calm: boolean): number {
    if (ms >= this.thunderAt) {
      this.thunder(this.volume, this.volume > 0.7);
      this.thunderAt = Infinity;
    }
    const stroke = rain > STORM ? strokeIn(ms) : undefined;
    const flash = stroke ? flashAt(ms - stroke.at) : 0;
    this.bolt.visible = flash > 0.02 && !calm;
    if (!stroke || flash === 0) return 0;
    if (stroke.at !== this.last) {
      this.last = stroke.at;
      this.draw(stroke);
      this.thunderAt = stroke.at + (stroke.distance / SOUND) * 1000;
      this.volume = 1 - 0.75 * ((stroke.distance - NEAR) / (FAR - NEAR));
    }
    this.glow.value = flash * 14;
    this.bolt.position.set(
      eye.x + Math.cos(this.angle) * DRAWN_AT,
      0,
      eye.z + Math.sin(this.angle) * DRAWN_AT,
    );
    return calm ? flash * 0.2 : flash * (1.1 - 0.5 * (stroke.distance / FAR));
  }

  /** A new crooked line from the clouds to the ground, with twigs. */
  private draw(stroke: Stroke): void {
    this.angle = stroke.angle;
    // Facing you: it only wanders sideways and down.
    this.bolt.rotation.y = -stroke.angle + Math.PI / 2;
    // A far one is smaller.
    const scale = 0.45 + 0.55 * (NEAR / stroke.distance);
    this.bolt.scale.set(scale, 1, scale);
    let o = 0;
    const p = this.positions;
    const line = (x0: number, y0: number, x1: number, y1: number, w: number) => {
      p.set([x0 - w, y0, 0, x0 + w, y0, 0, x1 + w, y1, 0], o);
      p.set([x0 - w, y0, 0, x1 + w, y1, 0, x1 - w, y1, 0], o + 9);
      o += 18;
    };
    const crooked = (
      x: number,
      y: number,
      steps: number,
      lean: number,
      drop: number,
      w: number,
      each?: (x: number, y: number) => void,
    ) => {
      for (let i = 0; i < steps; i++) {
        const nx = x + (Math.random() - 0.5) * drop * 1.3 + lean;
        const ny = y - drop * (0.6 + Math.random() * 0.8);
        line(x, y, nx, ny, w * (1 - (0.6 * i) / steps));
        x = nx;
        y = ny;
        each?.(x, y);
      }
    };
    const starts: [number, number][] = [];
    crooked(0, HIGH, STEPS, 0, HIGH / STEPS, 1.7, (x, y) => starts.push([x, y]));
    for (let t = 0; t < TWIGS; t++) {
      const [x, y] = starts[2 + ((t * 3) % (STEPS - 6))] as [number, number];
      crooked(x, y, TWIG_STEPS, (t % 2 ? 1 : -1) * 9, 13, 0.7);
    }
    p.fill(0, o);
    (this.bolt.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }
}
