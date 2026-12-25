import {
  after,
  bandpass,
  envelope,
  highpass,
  lowpass,
  mixInto,
  noise,
  normalise,
  samples,
  struck,
  vary,
  type Rng,
} from './dsp';

export const STEP_SURFACES = ['concrete', 'tile', 'metal', 'wood', 'carpet', 'grass'] as const;
export type StepSurface = (typeof STEP_SURFACES)[number];

/** What a shoe does on a surface. */
interface Ground {
  /** How bright the sole's scuff is (Hz), how long it lasts (s), how loud. */
  readonly scuff: readonly [hz: number, tau: number, gain: number];
  /** The heel's thump: its pitch, length and loudness. */
  readonly thump: readonly [hz: number, tau: number, gain: number];
  /** What the floor itself answers. */
  readonly rings: readonly (readonly [hz: number, gain: number, tau: number])[];
  /** Grains of sand under the sole, or blades of grass. */
  readonly grit: number;
  readonly loud: number;
}

const GROUNDS: Readonly<Record<StepSurface, Ground>> = {
  concrete: { scuff: [2600, 0.014, 1], thump: [82, 0.022, 0.55], rings: [], grit: 14, loud: 0.78 },
  tile: {
    scuff: [6500, 0.006, 1],
    thump: [130, 0.014, 0.5],
    rings: [
      [1820, 0.16, 0.012],
      [2710, 0.1, 0.008],
    ],
    grit: 3,
    loud: 0.78,
  },
  metal: {
    scuff: [5000, 0.012, 0.6],
    thump: [95, 0.03, 0.4],
    rings: [
      [1150, 0.3, 0.07],
      [1870, 0.22, 0.06],
      [2930, 0.14, 0.05],
    ],
    grit: 2,
    loud: 0.72,
  },
  wood: {
    scuff: [2200, 0.01, 0.6],
    thump: [105, 0.035, 0.8],
    rings: [
      [185, 0.5, 0.03],
      [318, 0.3, 0.022],
      [560, 0.14, 0.014],
    ],
    grit: 2,
    loud: 0.7,
  },
  carpet: { scuff: [700, 0.03, 1], thump: [70, 0.028, 0.7], rings: [], grit: 0, loud: 0.4 },
  grass: { scuff: [3600, 0.035, 0.7], thump: [62, 0.03, 0.4], rings: [], grit: 55, loud: 0.55 },
};

/** One footfall: the heel comes down, then the sole rolls after it. */
export function step(surface: StepSurface, rng: Rng): Float32Array {
  const ground = GROUNDS[surface];
  const out = samples(0.26);
  const [bright, scuffTau, scuffGain] = ground.scuff;
  const [low, thumpTau, thumpGain] = ground.thump;
  const press = (at: number, gain: number) => {
    const scuff = lowpass(highpass(noise(samples(0.12).length, rng), 220), bright * vary(rng, 0.2));
    mixInto(out, envelope(scuff, 0.0015, scuffTau * vary(rng, 0.2)), scuffGain * gain, at);
    const pitch = vary(rng, 0.1);
    mixInto(out, struck(0.12, [[low * pitch, 1, thumpTau]]), thumpGain * gain, at);
    mixInto(
      out,
      struck(
        0.2,
        ground.rings.map(([hz, g, tau]) => [hz * vary(rng, 0.04), g, tau] as const),
      ),
      gain,
      at,
    );
  };
  press(0, 1);
  const sole = after(0.055 + rng() * 0.03);
  press(sole, 0.4);
  for (let i = 0; i < ground.grit; i++) {
    const grain = envelope(
      bandpass(noise(samples(0.02).length, rng), 2500 + rng() * 5000, 2),
      0,
      0.003,
    );
    mixInto(out, grain, 0.1 + rng() * 0.35, Math.floor(rng() * sole * 1.6));
  }
  return normalise(out, ground.loud * vary(rng, 0.15));
}
