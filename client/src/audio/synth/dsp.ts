/** The small tools every sound is made with: noise, filters, envelopes, sweeps. */

/** Samples per second of every generated sound: as on a compact disc, so nothing sounds dull. */
export const SYNTH_RATE = 44_100;

export type Rng = () => number;

/** Small seeded generator (mulberry32): the same sounds every time the page loads. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const samples = (seconds: number) => new Float32Array(Math.round(seconds * SYNTH_RATE));
export const TAU = Math.PI * 2;

export function noise(length: number, rng: Rng): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = rng() * 2 - 1;
  return out;
}

/** One-pole low-pass, in place. */
export function lowpass(buf: Float32Array, hz: number): Float32Array {
  const k = 1 - Math.exp((-TAU * hz) / SYNTH_RATE);
  let y = 0;
  for (let i = 0; i < buf.length; i++) buf[i] = y += k * ((buf[i] as number) - y);
  return buf;
}

/** One-pole high-pass, in place. */
export function highpass(buf: Float32Array, hz: number): Float32Array {
  const k = 1 - Math.exp((-TAU * hz) / SYNTH_RATE);
  let low = 0;
  for (let i = 0; i < buf.length; i++) {
    low += k * ((buf[i] as number) - low);
    buf[i] = (buf[i] as number) - low;
  }
  return buf;
}

/** Resonant band-pass (a biquad): noise through it rings like struck metal. Returns a new array. */
export function bandpass(input: Float32Array, hz: number, q: number): Float32Array {
  const w = (TAU * hz) / SYNTH_RATE;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i] as number;
    const y = b0 * x - b0 * x2 - a1 * y1 - a2 * y2;
    out[i] = y;
    [x2, x1, y2, y1] = [x1, x, y1, y];
  }
  return out;
}

/** Sharp attack, exponential decay with time constant `tau` (s), starting `delay` seconds in. */
export function envelope(buf: Float32Array, attack: number, tau: number, delay = 0): Float32Array {
  for (let i = 0; i < buf.length; i++) {
    const t = i / SYNTH_RATE - delay;
    buf[i] =
      t < 0
        ? 0
        : (buf[i] as number) * Math.min(1, attack > 0 ? t / attack : 1) * Math.exp(-t / tau);
  }
  return buf;
}

/** A sine whose pitch slides from `from` to `to` Hz over `glide` seconds, then holds. */
export function sweep(length: number, from: number, to: number, glide: number): Float32Array {
  const out = new Float32Array(length);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = Math.min(1, i / SYNTH_RATE / glide);
    phase += (TAU * (from + (to - from) * t)) / SYNTH_RATE;
    out[i] = Math.sin(phase);
  }
  return out;
}

export function tone(length: number, hz: number): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = Math.sin((TAU * hz * i) / SYNTH_RATE);
  return out;
}

export function mixInto(
  target: Float32Array,
  source: Float32Array,
  gain: number,
  offset = 0,
): void {
  for (let i = 0; i < source.length && i + offset < target.length; i++)
    target[i + offset] = (target[i + offset] as number) + (source[i] as number) * gain;
}

/** Scales so the loudest sample is `peak`. */
export function normalise(buf: Float32Array, peak: number): Float32Array {
  let max = 0;
  for (const v of buf) max = Math.max(max, Math.abs(v));
  if (max > 0) for (let i = 0; i < buf.length; i++) buf[i] = ((buf[i] as number) / max) * peak;
  return buf;
}

/** Gentle saturation: makes a bang punchier without hard clipping. */
export function saturate(buf: Float32Array, drive: number): Float32Array {
  for (let i = 0; i < buf.length; i++) buf[i] = Math.tanh((buf[i] as number) * drive);
  return buf;
}

/** Filters a loop as if it had always been playing, so its end runs into its start without a click. */
export function circular(
  buf: Float32Array,
  filter: (b: Float32Array) => Float32Array,
): Float32Array {
  const twice = new Float32Array(buf.length * 2);
  twice.set(buf);
  twice.set(buf, buf.length);
  return filter(twice).slice(buf.length);
}

export const vary = (rng: Rng, amount: number) => 1 + (rng() * 2 - 1) * amount;

/**
 * Noise that starts bright and darkens: a low-pass (twice) whose cutoff falls from `from` to `to`
 * Hz, by most of the way in `tau` seconds. The air after every bang does this. In place.
 */
export function darkening(buf: Float32Array, from: number, to: number, tau: number): Float32Array {
  let a = 0;
  let b = 0;
  for (let i = 0; i < buf.length; i++) {
    const hz = to + (from - to) * Math.exp(-i / SYNTH_RATE / tau);
    const k = 1 - Math.exp((-TAU * hz) / SYNTH_RATE);
    a += k * ((buf[i] as number) - a);
    buf[i] = b += k * (a - b);
  }
  return buf;
}

/** Adds a sound into a loop; what runs over its end goes on at its start. */
export function mixRound(loop: Float32Array, source: Float32Array, gain: number, at: number): void {
  for (let i = 0; i < source.length; i++) {
    const to = (at + i) % loop.length;
    loop[to] = (loop[to] as number) + (source[i] as number) * gain;
  }
}

/** Something struck: a few of its own notes, each dying away in its own time. */
export function struck(
  seconds: number,
  notes: readonly (readonly [hz: number, gain: number, tau: number])[],
): Float32Array {
  const out = samples(seconds);
  for (const [hz, gain, tau] of notes) mixInto(out, envelope(tone(out.length, hz), 0, tau), gain);
  return out;
}

export const after = (seconds: number) => Math.round(seconds * SYNTH_RATE);
