import type { Scene } from 'three';
import { GroundMarks } from './GroundMarks';
import { Particles } from './Particles';

type Rng = () => number;

/**
 * Smoke, fire, sparks and tyre marks, by what they are rather than how they are drawn.
 * Pattern: Facade — Why: cars, guns and explosions ask for "a puff here"; that it is two pools of
 * points and a strip mesh (three draw calls in all) is nobody else's business.
 */
export class StreetEffects {
  readonly smoke: Particles;
  readonly glow: Particles;
  readonly marks: GroundMarks;

  constructor(
    scene: Scene,
    private readonly rng: Rng = Math.random,
  ) {
    this.smoke = new Particles(scene, 700, false);
    this.glow = new Particles(scene, 400, true);
    this.marks = new GroundMarks(scene);
  }

  /** `night` is 0 by day, 1 at night: smoke is only as bright as what lights it. */
  update(dtSeconds: number, night: number, heightPx: number): void {
    this.smoke.setView(1 - 0.72 * night, heightPx);
    this.glow.setView(1, heightPx);
    this.smoke.update(dtSeconds);
    this.glow.update(dtSeconds);
    this.marks.update();
  }

  private spread(by: number): number {
    return (this.rng() * 2 - 1) * by;
  }

  /** White smoke off a spinning or sliding tyre. */
  tyreSmoke(x: number, z: number, y = 0): void {
    this.puff(x, y + 0.2, z, 0xd8d8d8, 0.34, 0.55, 2.6, 0.9, 0.5);
  }

  /** Dry earth thrown up by wheels on open ground: low, thin and soon gone. */
  dirt(x: number, y: number, z: number): void {
    this.puff(
      x + this.spread(0.7),
      y + 0.15,
      z + this.spread(0.7),
      0x6e5f45,
      0.16,
      0.5,
      3.4,
      0.8,
      0.35,
    );
  }

  exhaust(x: number, z: number): void {
    this.puff(x, 0.3, z, 0xb0b0b0, 0.16, 0.16, 2.2, 0.7, 0.4);
  }

  /** Smoke from a damaged engine: grey at first, black when it is nearly done for. */
  engineSmoke(x: number, y: number, z: number, black: boolean): void {
    this.puff(x, y, z, black ? 0x1c1c1c : 0x8a8a8a, black ? 0.5 : 0.3, 0.5, 2.8, 1.5, 1.4);
  }

  private puff(
    x: number,
    y: number,
    z: number,
    color: number,
    alpha: number,
    size: number,
    grow: number,
    life: number,
    rise: number,
  ): void {
    this.smoke.add({
      x: x + this.spread(0.15),
      y,
      z: z + this.spread(0.15),
      vx: this.spread(0.5),
      vy: rise * (0.7 + this.rng() * 0.6),
      vz: this.spread(0.5),
      life: life * (0.8 + this.rng() * 0.5),
      size,
      grow,
      color,
      alpha,
      gravity: 0,
    });
  }

  flame(x: number, y: number, z: number, size = 0.7): void {
    this.glow.add({
      x: x + this.spread(0.35),
      y,
      z: z + this.spread(0.35),
      vx: this.spread(0.4),
      vy: 1.6 + this.rng() * 1.6,
      vz: this.spread(0.4),
      life: 0.35 + this.rng() * 0.3,
      size: size * (0.7 + this.rng() * 0.6),
      grow: -0.5,
      color: this.rng() < 0.5 ? 0xff7a1a : 0xffb52e,
      alpha: 0.75,
      gravity: 0,
    });
  }

  /** Metal on something hard: a spray of sparks away from it. */
  sparks(x: number, y: number, z: number, count: number, speed = 4): void {
    for (let i = 0; i < count; i++)
      this.glow.add({
        x,
        y,
        z,
        vx: this.spread(speed),
        vy: this.rng() * speed * 0.8,
        vz: this.spread(speed),
        life: 0.25 + this.rng() * 0.35,
        size: 0.07,
        grow: -0.6,
        color: 0xffc766,
        alpha: 1,
        gravity: 11,
      });
  }

  /** Somebody patched themselves up: green light rising round them. */
  heal(x: number, y: number, z: number): void {
    for (let i = 0; i < 26; i++) {
      const a = this.rng() * Math.PI * 2;
      this.glow.add({
        x: x + Math.cos(a) * 0.5,
        y: y + this.rng() * 1.1,
        z: z + Math.sin(a) * 0.5,
        vx: 0,
        vy: 0.8 + this.rng() * 1.1,
        vz: 0,
        life: 0.6 + this.rng() * 0.6,
        size: 0.1,
        grow: -0.5,
        color: 0x63f08a,
        alpha: 0.9,
        gravity: 0,
      });
    }
  }

  /** Dust knocked off a wall or the road. */
  dust(x: number, y: number, z: number, color = 0xa89f92): void {
    for (let i = 0; i < 3; i++) this.puff(x, y, z, color, 0.4, 0.14, 3, 0.45, 0.5);
  }

  explosion(x: number, y: number, z: number): void {
    // The flash, the fireball, what flies out of it and the smoke that stays.
    this.glow.add({
      x,
      y: y + 0.8,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0.18,
      size: 11,
      grow: 0.4,
      color: 0xffe2a0,
      alpha: 0.9,
      gravity: 0,
    });
    for (let i = 0; i < 46; i++) {
      const push = 2 + this.rng() * 5;
      const turn = this.rng() * Math.PI * 2;
      this.glow.add({
        x,
        y: y + 0.4,
        z,
        vx: Math.cos(turn) * push,
        vy: 1 + this.rng() * 6,
        vz: Math.sin(turn) * push,
        life: 0.4 + this.rng() * 0.5,
        size: 1.6 + this.rng() * 1.4,
        grow: 0.4,
        color: this.rng() < 0.4 ? 0xffc04a : 0xff6a14,
        alpha: 0.7,
        gravity: -1,
      });
    }
    this.sparks(x, y + 0.5, z, 40, 10);
    for (let i = 0; i < 30; i++)
      this.puff(
        x + this.spread(1.5),
        y + this.rng() * 1.5,
        z + this.spread(1.5),
        0x1a1a1a,
        0.65,
        1.6,
        2,
        2.6,
        1.8,
      );
  }
}
