import { raycastMap, type GameMap } from '@heist/shared';
import type { Point } from './AudioEngine';
import { Ground } from './Ground';
import { darkening, noise, normalise, samples, seeded, SYNTH_RATE } from './synth/dsp';

/** What a place does to sound. */
export const SPACES = ['open', 'street', 'hall', 'vault'] as const;
export type Space = (typeof SPACES)[number];

/** What the audio engine asks about the world around the listener. */
export interface Acoustics {
  spaceAt(at: Point): Space;
  /** Whether something solid stands between two places. */
  walled(from: Point, to: Point): boolean;
}

interface Echo {
  /** Until it has died away (s), and how fast it does (s to a third). */
  readonly seconds: number;
  readonly tau: number;
  /** How bright it starts and ends (Hz): stone and steel stay bright, distance does not. */
  readonly bright: number;
  readonly dark: number;
  /** The first walls to answer: after how long (s), and how loud. */
  readonly early: readonly (readonly [at: number, gain: number])[];
  /** How much of a sound comes back. */
  readonly wet: number;
}

const ECHOES: Readonly<Record<Space, Echo>> = {
  // Over grass and water hardly anything comes back, and late.
  open: { seconds: 2.4, tau: 0.6, bright: 900, dark: 250, early: [[0.31, 0.5]], wet: 0.22 },
  street: {
    seconds: 1.9,
    tau: 0.38,
    bright: 3600,
    dark: 500,
    early: [
      [0.058, 0.9],
      [0.094, 0.8],
      [0.17, 0.6],
      [0.262, 0.4],
    ],
    wet: 0.5,
  },
  hall: {
    seconds: 1.5,
    tau: 0.3,
    bright: 5200,
    dark: 1100,
    early: [
      [0.011, 0.8],
      [0.019, 0.7],
      [0.031, 0.6],
    ],
    wet: 0.6,
  },
  vault: {
    seconds: 1.1,
    tau: 0.22,
    bright: 9000,
    dark: 2600,
    early: [
      [0.006, 1],
      [0.01, 0.9],
      [0.016, 0.8],
      [0.023, 0.7],
    ],
    wet: 0.8,
  },
};

/** How a place answers a single clap, for the left ear and the right (no two walls are as far). */
export function answerOf(space: Space): readonly [Float32Array, Float32Array] {
  const { seconds, tau, bright, dark, early, wet } = ECHOES[space];
  const ear = (side: number) => {
    const rng = seeded(SPACES.indexOf(space) * 2 + side + 7);
    const out = darkening(noise(samples(seconds).length, rng), bright, dark, tau);
    const start = (early[0]?.[0] ?? 0) * SYNTH_RATE;
    for (let i = 0; i < out.length; i++) {
      const t = i / SYNTH_RATE;
      const builds = Math.min(1, Math.max(0, (i - start * 0.6) / (start + 1)));
      const ends = Math.min(1, (seconds - t) / 0.1);
      out[i] = (out[i] as number) * Math.exp(-t / tau) * builds * ends;
    }
    normalise(out, 0.5);
    for (const [at, gain] of early) {
      const i = Math.round(at * (1 + side * 0.07) * SYNTH_RATE);
      // A wall is not a mirror: what it sends back is spread over a millisecond.
      for (let k = 0; k < 40; k++)
        out[i + k] = (out[i + k] ?? 0) + gain * (rng() * 2 - 1) * (1 - k / 40);
    }
    // The same loudness whatever its length: as much energy as `wet` says.
    let energy = 0;
    for (const v of out) energy += v * v;
    const gain = wet / Math.sqrt(energy || 1);
    for (let i = 0; i < out.length; i++) out[i] = (out[i] as number) * gain;
    return out;
  };
  return [ear(0), ear(1)];
}

/** Walls this near on this many of the eight sides make a street (m). */
const STREET = { near: 34, sides: 4, height: 6 };
const EAR_CLEAR = 0.4;

/** The city, as ears know it. */
export class CityAcoustics implements Acoustics {
  constructor(
    private readonly map: GameMap,
    private readonly ground = new Ground(map),
  ) {}

  spaceAt(at: Point): Space {
    const floor = this.ground.floorAt(at);
    // The vaults are the rooms with steel floors.
    if (floor) return floor === 'steel' ? 'vault' : 'hall';
    let walls = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      // Above parked cars and hedges: only houses count.
      const y = Math.max(at.y, STREET.height);
      if (raycastMap(this.map, at.x, y, at.z, Math.cos(a), 0, Math.sin(a), STREET.near)) walls++;
    }
    return walls >= STREET.sides ? 'street' : 'open';
  }

  walled(from: Point, to: Point): boolean {
    const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
    const d = Math.hypot(dx, dy, dz);
    if (d < EAR_CLEAR * 3) return false;
    const reach = d - EAR_CLEAR;
    return (
      raycastMap(this.map, from.x, from.y, from.z, dx / d, dy / d, dz / d, reach) !== undefined
    );
  }
}
