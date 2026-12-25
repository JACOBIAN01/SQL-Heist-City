import {
  after,
  bandpass,
  circular,
  highpass,
  lowpass,
  mixInto,
  mixRound,
  noise,
  normalise,
  samples,
  SYNTH_RATE,
  TAU,
  type Rng,
} from './dsp';

/** The city from far away, 8 s: a low rumble, and cars passing somewhere behind the houses. */
export function cityHum(rng: Rng): Float32Array {
  const raw = noise(samples(8).length, rng);
  const out = circular(raw.slice(), (b) => lowpass(lowpass(b, 160), 240));
  normalise(out, 1);
  for (let i = 0; i < 6; i++) {
    const pass = lowpass(bandpass(noise(samples(3.4).length, rng), 340 + rng() * 380, 0.9), 900);
    for (let k = 0; k < pass.length; k++)
      pass[k] = (pass[k] as number) * Math.sin((Math.PI * k) / pass.length) ** 2;
    mixRound(out, normalise(pass, 1), 0.25 + rng() * 0.25, Math.floor(rng() * out.length));
  }
  return normalise(out, 0.5);
}

/** One bird's call: whistles that bend, a few in a row. */
function call(rng: Rng): Float32Array {
  const out = samples(1.1);
  const base = 2300 + rng() * 2600;
  const bend = (rng() - 0.4) * 1600;
  const each = 0.05 + rng() * 0.11;
  const count = 2 + Math.floor(rng() * 5);
  const trill = rng() < 0.4 ? 28 + rng() * 20 : 0;
  for (let n = 0; n < count; n++) {
    const length = samples(each).length;
    const start = after(n * each * 1.5);
    let turn = 0;
    for (let i = 0; i < length && start + i < out.length; i++) {
      const t = i / length;
      const wobble = trill ? Math.sin((TAU * trill * i) / SYNTH_RATE) * 260 : 0;
      turn += (TAU * (base + bend * t + n * 60 + wobble)) / SYNTH_RATE;
      out[start + i] = Math.sin(turn) * Math.sin(Math.PI * t) ** 1.5;
    }
  }
  return out;
}

/** Birds in the trees by day, 12 s: some near, most far. */
export function birds(rng: Rng): Float32Array {
  const out = samples(12);
  for (let i = 0; i < 17; i++)
    mixRound(out, call(rng), rng() ** 2 * 0.9 + 0.08, Math.floor(rng() * out.length));
  // Leaves, so that it is never quite silent.
  mixInto(
    out,
    circular(noise(out.length, rng), (b) => bandpass(b, 4200, 0.7)),
    0.05,
  );
  return normalise(out, 0.45);
}

/** Crickets on a warm night, 4 s: three of them, each with its own beat. */
export function crickets(rng: Rng): Float32Array {
  const out = samples(4);
  for (const [hz, beat, gain] of [
    [4400, 8, 1],
    [4850, 7, 0.6],
    [5300, 10, 0.35],
  ] as const)
    for (let i = 0; i < out.length; i++) {
      const t = i / SYNTH_RATE;
      // Chirps of three strokes, then a rest.
      const chirp = (t * beat) / 4 + gain;
      const stroke = Math.max(0, Math.sin(TAU * chirp * 8));
      const rest = chirp % 1 < 0.42 ? 1 : 0;
      out[i] = (out[i] as number) + Math.sin(TAU * hz * t) * stroke * rest * gain;
    }
  mixInto(
    out,
    circular(noise(out.length, rng), (b) => bandpass(b, 5200, 1)),
    0.12,
  );
  return normalise(out, 0.4);
}

/** A big room with its machines running, 2 s: air through the ducts, the hum of the lamps. */
export function roomTone(rng: Rng): Float32Array {
  const out = circular(noise(samples(2).length, rng), (b) => lowpass(lowpass(b, 260), 420));
  normalise(out, 1);
  for (let i = 0; i < out.length; i++) {
    const t = i / SYNTH_RATE;
    out[i] = (out[i] as number) + 0.12 * Math.sin(TAU * 120 * t) + 0.05 * Math.sin(TAU * 240 * t);
  }
  mixInto(
    out,
    circular(noise(out.length, rng), (b) => highpass(lowpass(b, 5000), 1500)),
    0.06,
  );
  return normalise(out, 0.5);
}

/** People talking, 8 s, too many and too far to follow a word. */
export function murmur(rng: Rng): Float32Array {
  const out = samples(8);
  for (let person = 0; person < 12; person++) {
    const pitch = person % 2 ? 105 + rng() * 35 : 185 + rng() * 50;
    let at = rng() * 8;
    for (let word = 0; word < 13; word++) {
      const long = 0.09 + rng() * 0.17;
      const say = samples(long);
      let turn = 0;
      for (let i = 0; i < say.length; i++) {
        const t = i / say.length;
        turn += (TAU * pitch * (1.08 - 0.16 * t)) / SYNTH_RATE;
        say[i] = Math.sin(turn) + 0.6 * Math.sin(2 * turn) + 0.4 * Math.sin(3 * turn + 1);
        say[i] = (say[i] as number) * Math.sin(Math.PI * t);
      }
      mixInto(say, noise(say.length, rng), 0.06);
      const mouth = bandpass(say, 380 + rng() * 420, 3);
      mixInto(mouth, bandpass(say, 1100 + rng() * 900, 5), 0.6);
      mixRound(out, mouth, 0.4 + rng() * 0.6, after(at % 8));
      at += long + 0.03 + (rng() < 0.25 ? 0.4 + rng() * 0.8 : 0);
    }
  }
  return normalise(
    circular(out, (b) => lowpass(b, 1900)),
    0.45,
  );
}
