import {
  after,
  bandpass,
  darkening,
  envelope,
  highpass,
  lowpass,
  mixInto,
  noise,
  normalise,
  samples,
  saturate,
  struck,
  sweep,
  SYNTH_RATE,
  vary,
  type Rng,
} from './dsp';

interface GunVoice {
  readonly seconds: number;
  /** The blast: how bright it starts (Hz), and how long it stands (s). */
  readonly bright: number;
  readonly blast: number;
  /** The boom under it: lowest pitch (Hz), length, loudness. */
  readonly boom: readonly [hz: number, tau: number, gain: number];
  /** Rolling away: how long and how loud. */
  readonly tail: readonly [tau: number, gain: number];
  /** Faster than sound: the bullet itself cracks. */
  readonly crack: number;
  /** The gun's own works, when they are heard (s) and how loud. */
  readonly works: readonly (readonly [at: number, gain: number])[];
}

const GUNS = {
  pistol: {
    seconds: 0.9,
    bright: 9500,
    blast: 0.03,
    boom: [120, 0.05, 0.9],
    tail: [0.16, 0.5],
    crack: 0,
    works: [
      [0.035, 0.12],
      [0.07, 0.1],
    ],
  },
  smg: {
    seconds: 0.6,
    bright: 8500,
    blast: 0.02,
    boom: [150, 0.035, 0.7],
    tail: [0.1, 0.4],
    crack: 0,
    works: [[0.03, 0.16]],
  },
  shotgun: {
    seconds: 1.3,
    bright: 6000,
    blast: 0.06,
    boom: [62, 0.12, 1.3],
    tail: [0.28, 0.7],
    crack: 0,
    // Pumped: back, and forward again.
    works: [
      [0.42, 0.2],
      [0.6, 0.24],
    ],
  },
  rifle: {
    seconds: 1.2,
    bright: 12000,
    blast: 0.028,
    boom: [88, 0.07, 1],
    tail: [0.24, 0.6],
    crack: 0.9,
    works: [[0.045, 0.12]],
  },
  sniper: {
    seconds: 2,
    bright: 13000,
    blast: 0.045,
    boom: [52, 0.16, 1.3],
    tail: [0.45, 0.75],
    crack: 1.2,
    works: [],
  },
} as const satisfies Record<string, GunVoice>;
export type GunName = keyof typeof GUNS;

/** Steel on steel, small and dry. */
const clack = (rng: Rng): Float32Array => {
  const out = envelope(
    bandpass(noise(samples(0.05).length, rng), 2900 * vary(rng, 0.15), 3),
    0,
    0.006,
  );
  mixInto(
    out,
    struck(0.05, [
      [3900 * vary(rng, 0.1), 0.3, 0.012],
      [6100 * vary(rng, 0.1), 0.2, 0.008],
    ]),
    1,
  );
  return out;
};

export function gunshot(gun: GunName, rng: Rng): Float32Array {
  const v: GunVoice = GUNS[gun];
  const out = samples(v.seconds);
  if (v.crack) {
    // The wave of a bullet faster than sound: up, down past nothing, and back, in half a millisecond.
    const n = after(0.0006);
    for (let i = 0; i < n; i++) out[i] = v.crack * (1 - (2 * i) / n);
  }
  const blast = darkening(noise(out.length, rng), v.bright * vary(rng, 0.1), 420, v.blast);
  mixInto(out, envelope(blast, 0.0003, v.blast), 2.2);
  mixInto(out, envelope(highpass(noise(out.length, rng), 3000), 0, 0.0025), 0.8);
  const [hz, tau, gain] = v.boom;
  mixInto(out, envelope(sweep(out.length, hz * 3, hz, 0.03), 0.0008, tau), gain);
  const loud = saturate(normalise(out, 1), 3);
  // Rolling away between the walls: dark, uneven, long.
  const [last, much] = v.tail;
  const roll = darkening(noise(out.length, rng), 2600, 260, last * 0.6);
  let swell = 1;
  for (let i = 0; i < roll.length; i++) {
    if (i % 900 === 0) swell += (0.5 + rng() - swell) * 0.6;
    roll[i] = (roll[i] as number) * swell;
  }
  mixInto(loud, normalise(envelope(roll, 0.012, last), 1), much * 0.6);
  for (const [at, g] of v.works)
    mixInto(loud, normalise(clack(rng), 1), g, after(at * vary(rng, 0.08)));
  // Nothing is left at the end: it fades over the last tenth.
  const fade = loud.length * 0.1;
  for (let i = 0; i < loud.length; i++)
    loud[i] = (loud[i] as number) * Math.min(1, (loud.length - 1 - i) / fade);
  return normalise(loud, 0.95);
}

export function dryFire(rng: Rng): Float32Array {
  const out = samples(0.12);
  mixInto(out, clack(rng), 1);
  mixInto(out, clack(rng), 0.5, after(0.045));
  return normalise(out, 0.4);
}

/** A camera's shutter: open, and shut. */
export function shutter(rng: Rng): Float32Array {
  const out = samples(0.22);
  mixInto(out, clack(rng), 0.8);
  mixInto(out, clack(rng), 1, after(0.075));
  mixInto(out, envelope(highpass(noise(out.length, rng), 1800), 0.004, 0.03), 0.3, after(0.02));
  return normalise(out, 0.45);
}

/** An empty case: it drops, bounces and rolls, each bounce sooner and softer. */
export function casing(rng: Rng): Float32Array {
  const out = samples(0.9);
  let at = 0;
  let gap = 0.16 * vary(rng, 0.2);
  for (let i = 0; i < 7; i++) {
    const v = vary(rng, 0.06);
    const ting = struck(0.2, [
      [4300 * v, 1, 0.03],
      [6900 * v, 0.7, 0.022],
      [9800 * v, 0.4, 0.014],
    ]);
    mixInto(out, ting, 0.72 ** i, after(at));
    at += gap;
    gap *= 0.66;
  }
  return normalise(out, 0.35);
}

/** A bullet going by the ear. */
export function whizz(rng: Rng): Float32Array {
  const out = samples(0.35);
  const n = noise(out.length, rng);
  let y = 0;
  let last = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SYNTH_RATE;
    // Its pitch falls as it passes, and it is loudest right then.
    const hz = 1100 + 5200 / (1 + Math.exp((t - 0.09) * 45));
    const k = 1 - Math.exp((-Math.PI * 2 * hz) / SYNTH_RATE);
    y += k * ((n[i] as number) - y);
    out[i] = (y - last) * Math.exp(-(((t - 0.09) / 0.045) ** 2));
    last = y;
  }
  mixInto(out, envelope(highpass(noise(out.length, rng), 2500), 0, 0.002), 0.12, after(0.085));
  return normalise(out, 0.6);
}

/** Something blown up: the wave, a roar that sinks into the ground, and what comes down after. */
export function explosion(rng: Rng): Float32Array {
  const out = samples(3);
  const n = after(0.002);
  for (let i = 0; i < n; i++) out[i] = 1 - (2 * i) / n;
  mixInto(out, envelope(sweep(out.length, 88, 24, 0.4), 0.002, 0.45), 1.3);
  mixInto(out, envelope(darkening(noise(out.length, rng), 6500, 130, 0.16), 0.002, 0.5), 5);
  const loud = saturate(normalise(out, 1), 3);
  for (let i = 0; i < 26; i++) {
    const at = 0.35 + rng() ** 1.6 * 1.9;
    const ring = bandpass(noise(samples(0.12).length, rng), 700 + rng() * 4200, 14);
    mixInto(loud, envelope(ring, 0, 0.02 + rng() * 0.03), 0.4 + rng() * 0.6, after(at));
  }
  mixInto(loud, envelope(lowpass(noise(loud.length, rng), 260), 0.3, 0.6), 1.2);
  const fade = loud.length * 0.15;
  for (let i = 0; i < loud.length; i++)
    loud[i] = (loud[i] as number) * Math.min(1, (loud.length - 1 - i) / fade);
  return normalise(loud, 0.95);
}
