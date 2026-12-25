import type { AudioSettings } from '@heist/shared';
import type { AudioOut, LoopHandle, Point } from './AudioEngine';
import type { SoundName } from './synth';

/** What the place the listener is in is like. */
export interface Surroundings {
  /** How hard it is raining, and how dark it is, 0 to 1. */
  readonly rain: number;
  readonly night: number;
  /** 0 among the houses, 1 well out of town. */
  readonly country: number;
  readonly indoors: boolean;
  /** How many people walk or stand within earshot of talking. */
  readonly people: number;
}

/** How loud each background sound is at its loudest, next to the wind. */
const LEVELS = { rain: 3, city: 2.2, birds: 2.2, crickets: 1.7, room: 1.6, murmur: 2.2 } as const;
type Background = keyof typeof LEVELS;
/** This many people talking near by are a crowd. */
const CROWD = 16;
/** How much of the street comes in through walls and windows, and how dull. */
const INDOORS = { gain: 0.35, muffled: 0.75 };
/** Quieter than this it is not played at all. */
const SILENT = 0.02;
/** Coming in from outside, the ears take about this long to get used to it (s). */
const SETTLE = 0.6;
/** Far-off sirens: how far away (m), how loud and how long (s). */
const SIREN = { distance: 140, reach: 60, volume: 0.6, seconds: 9 };

/** How loud each background sound should be, 0 to 1, in such surroundings. */
export function levelsFor(s: Surroundings): Record<Background, number> {
  const dry = 1 - s.rain;
  const outside = s.indoors ? INDOORS.gain : 1;
  return {
    rain: s.rain * outside,
    // Fewer cars at night; out of town the city is a hum behind you.
    city: (1 - 0.45 * s.night) * (1 - 0.75 * s.country) * outside,
    birds: (s.indoors ? 0.15 : 1) * (1 - s.night) * dry * (0.45 + 0.55 * s.country),
    crickets: (s.indoors ? 0 : 1) * s.night * dry * (0.15 + 0.85 * s.country),
    room: s.indoors ? 1 : 0,
    murmur: s.indoors ? 0 : Math.min(1, s.people / CROWD) * (0.4 + 0.6 * dry),
  };
}

/**
 * The sound of just being somewhere: wind, rain, traffic behind the houses, birds or crickets,
 * people talking, the hum of a bank's rooms; and now and then a siren far off.
 */
export class Ambience {
  private readonly playing = new Map<Background, LoopHandle>();
  private readonly heard: Record<Background, number> = {
    rain: 0,
    city: 0,
    birds: 0,
    crickets: 0,
    room: 0,
    murmur: 0,
  };
  private wind: LoopHandle | undefined;
  private time = 0;
  private siren: { loop: LoopHandle | undefined; ends: number } | undefined;
  private nextSiren: number;

  constructor(
    private readonly out: AudioOut,
    private readonly settings: AudioSettings,
    private readonly random: () => number,
  ) {
    this.nextSiren = this.sirenGap();
  }

  update(here: Surroundings, ear: Point, dt: number): void {
    this.time += dt;
    const { ambienceVolume } = this.settings;
    const muffled = here.indoors ? INDOORS.muffled : 0;
    this.wind ??= this.out.loop('wind', { volume: ambienceVolume });
    // A storm also blows harder, and so does the open country.
    const blows = (1 + here.rain) * (1 + 0.6 * here.country);
    this.wind?.setVolume(ambienceVolume * blows * (here.indoors ? INDOORS.gain : 1));
    this.wind?.setMuffled(muffled);
    const want = levelsFor(here);
    const settle = Math.min(1, dt / SETTLE);
    for (const name of Object.keys(LEVELS) as Background[]) {
      this.heard[name] += (want[name] - this.heard[name]) * settle;
      this.background(name, want[name], this.heard[name] * LEVELS[name] * ambienceVolume);
      if (name !== 'room') this.playing.get(name)?.setMuffled(muffled);
    }
    this.farSiren(ear);
  }

  private background(name: Background, want: number, volume: number): void {
    const loop = this.playing.get(name);
    if (want > SILENT) {
      if (loop) loop.setVolume(volume);
      else {
        const started = this.out.loop(name satisfies SoundName, { volume });
        if (started) this.playing.set(name, started);
      }
    } else if (loop) {
      loop.stop();
      this.playing.delete(name);
      this.heard[name] = 0;
    }
  }

  /** Now and then a siren somewhere far off in the city, passing by. */
  private farSiren(ear: Point): void {
    if (this.siren && this.time >= this.siren.ends) {
      this.siren.loop?.stop();
      this.siren = undefined;
    }
    if (this.time < this.nextSiren) return;
    this.nextSiren = this.time + this.sirenGap();
    const angle = this.random() * Math.PI * 2;
    const at = {
      x: ear.x + Math.cos(angle) * SIREN.distance,
      y: 2,
      z: ear.z + Math.sin(angle) * SIREN.distance,
    };
    this.siren?.loop?.stop();
    this.siren = {
      loop: this.out.loop('siren', { at, reach: SIREN.reach, volume: SIREN.volume }),
      ends: this.time + SIREN.seconds,
    };
  }

  private sirenGap(): number {
    const { sirenMinSeconds: min, sirenMaxSeconds: max } = this.settings;
    return min + this.random() * Math.max(0, max - min);
  }
}
