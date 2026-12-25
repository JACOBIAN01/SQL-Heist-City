import {
  after,
  bandpass,
  circular,
  darkening,
  envelope,
  highpass,
  lowpass,
  mixInto,
  mixRound,
  noise,
  normalise,
  samples,
  saturate,
  struck,
  sweep,
  type Rng,
} from './dsp';

/**
 * An engine turning over, as one loop of a second: every cylinder's blow rings through the exhaust,
 * no two quite as hard. `firing` blows a second (a whole number, so the loop has no seam); the
 * car's speed raises its playback rate.
 */
export function engine(firing: number, roughness: number, rng: Rng): Float32Array {
  const out = samples(1);
  const cylinders = [1, 0.82, 0.95, 0.87];
  for (let i = 0; i < firing; i++) {
    const blow = struck(0.09, [
      [firing * 1.5, 0.9, 0.022],
      [170, 0.6, 0.014],
      [330, 0.35, 0.009],
      [610, 0.2, 0.005],
    ]);
    const puff = envelope(bandpass(noise(blow.length, rng), 900 + firing * 6, 1.2), 0.001, 0.007);
    mixInto(blow, puff, roughness);
    const hard = (cylinders[i % 4] as number) * (1 + (rng() - 0.5) * 0.25);
    mixRound(out, blow, hard, Math.round((i / firing) * out.length));
  }
  // Belts, valves and air going in.
  const air = noise(out.length, rng);
  mixInto(
    out,
    circular(air, (b) => bandpass(b, 1600, 0.8)),
    roughness * 0.12,
  );
  return normalise(saturate(normalise(out, 1), 1.6), 0.5);
}

/** Tyres rolling over asphalt, 2 s. */
export function rolling(rng: Rng): Float32Array {
  const raw = noise(samples(2).length, rng);
  const out = circular(raw.slice(), (b) => lowpass(lowpass(b, 900), 1400));
  mixInto(
    out,
    circular(raw, (b) => bandpass(b, 2600, 1)),
    0.12,
  );
  return normalise(out, 0.5);
}

/** Tyres howling, a second: rough notes close together that waver, with rubber hissing under them. */
export function skid(rng: Rng): Float32Array {
  const out = samples(1);
  const hiss = noise(out.length, rng);
  for (const [hz, q, gain] of [
    [860, 22, 1],
    [1240, 26, 0.7],
    [1910, 20, 0.3],
  ] as const)
    mixInto(
      out,
      circular(hiss.slice(), (b) => bandpass(b, hz, q)),
      gain,
    );
  mixInto(
    out,
    circular(hiss.slice(), (b) => highpass(b, 2500)),
    0.02,
  );
  return normalise(saturate(normalise(out, 1), 2), 0.4);
}

/** A crash: the thud of two tons, sheet metal folding, and a window coming down in pieces. */
export function crash(rng: Rng): Float32Array {
  const out = samples(1.8);
  mixInto(out, envelope(sweep(out.length, 130, 42, 0.08), 0.001, 0.12), 1.3);
  mixInto(out, envelope(darkening(noise(out.length, rng), 7000, 300, 0.05), 0.001, 0.14), 3);
  for (let i = 0; i < 9; i++) {
    const fold = bandpass(noise(samples(0.25).length, rng), 320 + rng() * 2100, 10);
    mixInto(out, envelope(fold, 0.002, 0.03 + rng() * 0.07), 1.2, after(rng() ** 2 * 0.35));
  }
  const loud = saturate(normalise(out, 1), 2.4);
  for (let i = 0; i < 38; i++) {
    const hz = 3200 + rng() * 7500;
    const shard = struck(0.12, [
      [hz, 1, 0.008 + rng() * 0.02],
      [hz * 1.47, 0.5, 0.008],
    ]);
    mixInto(loud, shard, 0.05 + rng() * 0.13, after(0.05 + rng() ** 1.8 * 1.3));
  }
  return normalise(loud, 0.9);
}
