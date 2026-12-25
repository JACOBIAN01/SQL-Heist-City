import { SOFT_ROUND, type LightGrid, type StreetLight } from '../LightGrid';

interface Flash {
  x: number;
  y: number;
  z: number;
  reach: number;
  r: number;
  g: number;
  b: number;
  age: number;
  life: number;
}

const MOST = 40;

/**
 * Light that comes and goes: a shot, an explosion, a fire. It really shines on the street, the walls
 * and the people around (through the light grid).
 * Pattern: Object Pool — Why: every shot of a hundred players makes one; the oldest makes room.
 */
export class Flashes {
  private readonly all: Flash[] = Array.from({ length: MOST }, () => ({
    x: 0,
    y: 0,
    z: 0,
    reach: 1,
    r: 0,
    g: 0,
    b: 0,
    age: 0,
    life: 0,
  }));
  private readonly light: StreetLight = {
    x: 0,
    y: 0,
    z: 0,
    reach: 1,
    r: 0,
    g: 0,
    b: 0,
    mains: false,
    ...SOFT_ROUND,
  };
  private next = 0;

  /** `power` is its strength at first, `life` how long (s) it takes to go out. */
  add(
    x: number,
    y: number,
    z: number,
    power: number,
    reach: number,
    life: number,
    [r, g, b]: readonly [number, number, number] = [1, 0.62, 0.28],
  ): void {
    const f = this.all[this.next] as Flash;
    this.next = (this.next + 1) % MOST;
    f.x = x;
    f.y = y;
    f.z = z;
    f.reach = reach;
    f.r = r * power;
    f.g = g * power;
    f.b = b * power;
    f.age = 0;
    f.life = life;
  }

  update(dt: number): void {
    for (const f of this.all) if (f.age < f.life) f.age += dt;
  }

  /** Writes those that still shine into the frame's lights. */
  shine(grid: Pick<LightGrid, 'add'>): void {
    const { light } = this;
    for (const f of this.all) {
      if (f.age >= f.life) continue;
      const left = (1 - f.age / f.life) ** 2;
      light.x = f.x;
      light.y = f.y;
      light.z = f.z;
      light.reach = f.reach;
      light.r = f.r * left;
      light.g = f.g * left;
      light.b = f.b * left;
      grid.add(light);
    }
  }

  /** How many shine now (for tests). */
  get count(): number {
    return this.all.filter((f) => f.age < f.life).length;
  }
}
