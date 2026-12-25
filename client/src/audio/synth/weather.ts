import {
  SYNTH_RATE,
  type Rng,
  samples,
  TAU,
  noise,
  lowpass,
  highpass,
  bandpass,
  envelope,
  mixInto,
  normalise,
  saturate,
  circular,
} from './dsp';

/** Wind, 4 s: filtered noise whose brightness and loudness swell once per loop. */
export function wind(rng: Rng): Float32Array {
  const raw = noise(samples(4).length, rng);
  const out = circular(raw, (b) => {
    // A low-pass whose cutoff drifts with a slow swell.
    let y = 0;
    for (let i = 0; i < b.length; i++) {
      const swell = 0.5 + 0.5 * Math.sin((TAU * i) / raw.length);
      const k = 1 - Math.exp((-TAU * (180 + 520 * swell)) / SYNTH_RATE);
      b[i] = y += k * ((b[i] as number) - y);
    }
    return b;
  });
  for (let i = 0; i < out.length; i++)
    out[i] = (out[i] as number) * (0.55 + 0.45 * Math.sin((TAU * i) / out.length + 1));
  return normalise(out, 0.5);
}

/** Rain, 2 s: a steady hiss of high noise with a faint patter that comes and goes. */
export function rain(rng: Rng): Float32Array {
  const raw = noise(samples(2).length, rng);
  const out = circular(raw, (b) => highpass(lowpass(b, 7000), 900));
  for (let i = 0; i < out.length; i++) {
    const patter =
      0.8 + 0.2 * Math.sin((TAU * 9 * i) / out.length) * Math.sin((TAU * 2 * i) / out.length);
    out[i] = (out[i] as number) * patter;
  }
  return normalise(out, 0.5);
}

/** Thunder, 4 s: rolling low noise in slow swells; close by, it starts with a crack. */
export function thunder(rng: Rng, near: boolean): Float32Array {
  const out = samples(4);
  const deep = lowpass(lowpass(noise(out.length, rng), near ? 170 : 95), near ? 260 : 130);
  mixInto(out, envelope(deep.slice(), near ? 0.01 : 0.5, 1.3), 5);
  for (let i = 0; i < 6; i++)
    mixInto(
      out,
      envelope(deep.slice(), 0.12 + rng() * 0.2, 0.45, 0.3 + rng() * 2.4),
      2 + rng() * 3,
    );
  if (near)
    for (let i = 0; i < 7; i++) {
      const tear = bandpass(noise(out.length, rng), 900 + rng() * 1800, 0.8);
      mixInto(out, envelope(tear, 0.002, 0.05 + rng() * 0.08, rng() * 0.32), 0.9);
    }
  return normalise(saturate(out, 1.3), 0.9);
}
