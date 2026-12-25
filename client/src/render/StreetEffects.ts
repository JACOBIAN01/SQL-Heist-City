import type { Scene } from 'three';
import type { LightGrid } from './LightGrid';
import { GroundMarks } from './GroundMarks';
import { Particles } from './Particles';
import { Flashes } from './action/Flashes';
import { Puffs, type Around, type Puff } from './action/Puffs';
import { Sparks } from './action/Sparks';

type Rng = () => number;
type Place = { readonly x: number; readonly y: number; readonly z: number };

export interface StreetAround extends Around {
  /** The height of what lies under a place, for what falls. */
  readonly floor?: (x: number, y: number, z: number) => number;
}

/**
 * Smoke, fire, sparks and tyre marks, by what they are rather than how they are drawn.
 * Pattern: Facade — Why: cars, guns and explosions ask for "a puff here"; which pools of puffs,
 * streaks and lights that takes (a few draw calls in all) is nobody else's business.
 */
export class StreetEffects {
  readonly smoke: Puffs;
  readonly hot: Sparks;
  readonly flashes = new Flashes();
  /** The green light of healing: no fire, and lit by nothing. */
  readonly glow: Particles;
  readonly marks: GroundMarks;
  /** The height of what lies under a place. */
  readonly floor: NonNullable<StreetAround['floor']>;

  constructor(
    scene: Scene,
    private readonly rng: Rng = Math.random,
    around: StreetAround = {},
  ) {
    this.smoke = new Puffs(scene, 900, around);
    this.hot = new Sparks(scene);
    this.glow = new Particles(scene, 160, true);
    this.marks = new GroundMarks(scene);
    this.floor = around.floor ?? (() => 0);
  }

  update(dtSeconds: number, eye?: Place): void {
    this.smoke.update(dtSeconds, eye);
    this.hot.update(dtSeconds);
    this.flashes.update(dtSeconds);
    this.glow.update(dtSeconds);
    this.marks.update();
  }

  /** Lets fires, shots and explosions shine on the street. */
  shine(grid: Pick<LightGrid, 'add'>): void {
    this.flashes.shine(grid);
  }

  private spread(by: number): number {
    return (this.rng() * 2 - 1) * by;
  }

  /** White smoke off a spinning or sliding tyre: it hugs the road and hangs there. */
  tyreSmoke(x: number, z: number, y = 0): void {
    this.puff(x, y + 0.22, z, 0xe6e6e6, 0.3, {
      size: 0.7,
      grow: 4,
      life: 1.7,
      vy: 0.45,
      spread: 0.8,
      drag: 1.2,
    });
  }

  /** Dry earth thrown up by wheels on open ground: low, thin and soon gone. */
  dirt(x: number, y: number, z: number): void {
    this.puff(x + this.spread(0.7), y + 0.2, z + this.spread(0.7), 0x9a8462, 0.32, {
      size: 0.8,
      grow: 3.6,
      life: 1.4,
      vy: 0.7,
      spread: 0.7,
      drag: 1.5,
    });
  }

  exhaust(x: number, z: number): void {
    this.puff(x, 0.3, z, 0xc4c4c8, 0.13, { size: 0.22, grow: 3.4, life: 1, vy: 0.4, spread: 0.3 });
  }

  /** Smoke from a damaged engine: grey at first, black when it is nearly done for. */
  engineSmoke(x: number, y: number, z: number, black: boolean): void {
    this.puff(x, y, z, black ? 0x47413d : 0xb0b0b0, black ? 0.8 : 0.42, {
      size: 0.75,
      grow: 4.2,
      life: black ? 3.4 : 2.2,
      vy: 1.5,
      spread: 0.35,
      drag: 0.35,
      lift: 0.35,
    });
  }

  private puff(
    x: number,
    y: number,
    z: number,
    color: number,
    alpha: number,
    how: {
      readonly size: number;
      readonly grow: number;
      readonly life: number;
      readonly vy: number;
      readonly spread: number;
      readonly drag?: number;
      readonly lift?: number;
    } & Pick<Puff, 'heat' | 'cools'>,
  ): void {
    const { rng } = this;
    this.smoke.add({
      ...how,
      x: x + this.spread(0.12),
      y,
      z: z + this.spread(0.12),
      vx: this.spread(how.spread),
      vy: how.vy * (0.7 + rng() * 0.6),
      vz: this.spread(how.spread),
      life: how.life * (0.8 + rng() * 0.5),
      size: how.size * (0.8 + rng() * 0.4),
      color,
      alpha,
    });
  }

  /** One lick of a fire. It turns to black smoke by itself, and now and then lights up the street. */
  flame(x: number, y: number, z: number, size = 0.7): void {
    const { rng } = this;
    this.smoke.add({
      x: x + this.spread(0.4 * size),
      y: y + this.spread(0.1),
      z: z + this.spread(0.4 * size),
      vx: this.spread(0.35),
      vy: 1.5 + rng() * 1.6,
      vz: this.spread(0.35),
      life: 0.65 + rng() * 0.6,
      size: size * (0.8 + rng() * 0.8),
      grow: 0.25,
      color: 0x3a3430,
      alpha: 0.6,
      heat: 0.85 + rng() * 0.3,
      cools: 0.5,
      lift: 1.6,
    });
    if (rng() < 0.3) this.flashes.add(x, y + 0.7, z, (28 + rng() * 34) * size, 15, 0.32);
    if (rng() < 0.12) this.sparks(x, y + 0.4, z, 1, 2.2);
  }

  /** Metal on something hard: a spray of sparks away from it. */
  sparks(x: number, y: number, z: number, count: number, speed = 4): void {
    const { rng } = this;
    const floor = this.floor(x, y, z);
    for (let i = 0; i < count; i++) {
      const push = 0.35 + rng() * 0.65;
      this.hot.add(
        {
          x,
          y,
          z,
          vx: this.spread(speed) * push,
          vy: (0.1 + rng()) * speed * 0.9 * push,
          vz: this.spread(speed) * push,
          life: 0.25 + rng() * rng() * 0.9,
          thick: 0.004 + rng() * 0.004,
        },
        floor,
      );
    }
    if (count > 5) this.flashes.add(x, y, z, count * 0.9, 5, 0.12);
  }

  /** What comes out of a gun: a light, a jet of hot gas, a few grains of powder, and a wisp of smoke. */
  muzzle(at: Place, way: Place, blast: number): void {
    const { rng } = this;
    const { x, y, z } = at;
    this.flashes.add(x + way.x * 0.3, y + 0.1, z + way.z * 0.3, 42 * blast, 8 + 2 * blast, 0.08);
    for (let i = 0; i < 2 + blast; i++) {
      const push = 0.6 + rng() * 3 * blast;
      this.smoke.add({
        x: x + way.x * 0.12,
        y: y + way.y * 0.12,
        z: z + way.z * 0.12,
        vx: way.x * push + this.spread(0.25),
        vy: way.y * push + this.spread(0.25) + 0.15,
        vz: way.z * push + this.spread(0.25),
        life: 0.5 + rng() * 0.7,
        size: 0.09 + 0.03 * blast,
        grow: 4.5,
        color: 0xc9c6c0,
        alpha: 0.2,
        drag: 7,
        lift: 0.35,
      });
    }
    // What is left in the barrel curls up out of it.
    this.puff(x, y, z, 0xd2d0cc, 0.13, {
      size: 0.05,
      grow: 6,
      life: 1.5,
      vy: 0.35,
      spread: 0.06,
      lift: 0.2,
    });
    const floor = this.floor(x, y, z);
    for (let i = 0; i < 2 * blast; i++) {
      const push = 6 + rng() * 10;
      this.hot.add(
        {
          x,
          y,
          z,
          vx: way.x * push + this.spread(2),
          vy: way.y * push + this.spread(2),
          vz: way.z * push + this.spread(2),
          life: 0.05 + rng() * 0.12,
          thick: 0.003,
        },
        floor,
      );
    }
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
    this.flashes.add(x, y + 1, z, 14, 6, 0.9, [0.3, 1, 0.45]);
  }

  /** Dust knocked off a wall or the road. */
  dust(x: number, y: number, z: number, color = 0xa89f92, much = 3): void {
    for (let i = 0; i < much; i++)
      this.puff(x, y, z, color, 0.42, {
        size: 0.16,
        grow: 4.5,
        life: 0.8,
        vy: 0.5,
        spread: 0.8,
        drag: 3,
      });
  }

  /** The flash, the fireball that turns to smoke, what flies out of it, and dust along the road. */
  explosion(x: number, y: number, z: number): void {
    const { rng } = this;
    this.flashes.add(x, y + 1.6, z, 1500, 60, 0.35, [1, 0.72, 0.42]);
    this.flashes.add(x, y + 2.4, z, 420, 42, 2.4);
    for (let i = 0; i < 46; i++) {
      const turn = rng() * Math.PI * 2;
      const push = 2.5 + rng() * 8;
      this.smoke.add({
        x: x + this.spread(0.6),
        y: y + 0.5 + rng(),
        z: z + this.spread(0.6),
        vx: Math.cos(turn) * push,
        vy: 1.5 + rng() * 9,
        vz: Math.sin(turn) * push,
        life: 2 + rng() * 2.4,
        size: 1.6 + rng() * 1.6,
        grow: 1.6,
        color: 0x544c45,
        alpha: 0.9,
        heat: 1.3 + rng() * 0.9,
        cools: 0.4 + rng() * 0.45,
        drag: 2.6,
        lift: 2.2,
      });
    }
    // A column of smoke that stays, and a ring of dust that runs along the road.
    for (let i = 0; i < 34; i++)
      this.puff(x + this.spread(1.4), y + 0.5 + rng() * 2, z + this.spread(1.4), 0x5c534c, 0.9, {
        size: 2,
        grow: 2.4,
        life: 6.5,
        vy: 0.6 + rng() * 5,
        spread: 0.9,
        drag: 0.5,
        lift: 0.4,
        heat: rng() < 0.4 ? 0.8 : 0,
        cools: 0.7,
      });
    for (let i = 0; i < 26; i++) {
      const turn = ((i + rng()) / 26) * Math.PI * 2;
      const push = 9 + rng() * 5;
      this.smoke.add({
        x: x + Math.cos(turn),
        y: y + 0.35,
        z: z + Math.sin(turn),
        vx: Math.cos(turn) * push,
        vy: 0.5 + rng() * 0.5,
        vz: Math.sin(turn) * push,
        life: 1.6 + rng() * 1.2,
        size: 1.1,
        grow: 2.8,
        color: 0xa99d8c,
        alpha: 0.4,
        drag: 2.8,
      });
    }
    this.sparks(x, y + 0.8, z, 90, 17);
  }
}
