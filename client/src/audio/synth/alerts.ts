import {
  after,
  bandpass,
  darkening,
  envelope,
  lowpass,
  mixInto,
  noise,
  normalise,
  samples,
  saturate,
  struck,
  sweep,
  SYNTH_RATE,
  TAU,
  tone,
  vary,
  type Rng,
} from './dsp';

/** Notes (Hz) played one after another, each `gap` seconds apart, ringing for `tau`. */
export function chime(
  notes: readonly number[],
  gap: number,
  tau: number,
  seconds: number,
): Float32Array {
  const out = samples(seconds);
  notes.forEach((hz, i) => {
    const note = envelope(tone(out.length, hz), 0.003, tau);
    mixInto(note, envelope(tone(out.length, hz * 2), 0.003, tau / 2), 0.25);
    mixInto(out, note, 1, Math.round(i * gap * SYNTH_RATE));
  });
  return normalise(out, 0.45);
}

/**
 * Police siren wail, 2 s: pitch up and back down. The average pitch times the
 * length is a whole number of cycles, so the wave meets itself at the seam.
 */
export function siren(): Float32Array {
  const out = samples(2);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    const tri = t < 0.5 ? t * 2 : 2 - t * 2;
    phase += (TAU * (650 + 650 * tri)) / SYNTH_RATE;
    out[i] = Math.sin(phase) + 0.3 * Math.sin(phase * 3);
  }
  return normalise(out, 0.4);
}

/** Bank alarm bell, 1 s: a hammer striking 16 times a second, each strike ringing on. */
export function alarm(): Float32Array {
  const loop = samples(1).length;
  const out = new Float32Array(loop * 2);
  const period = loop / 16;
  for (let strike = 0; strike < 32; strike++) {
    const start = Math.round(strike * period);
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / SYNTH_RATE;
      const decay = Math.exp(-t / 0.05);
      if (decay < 1e-3) break;
      out[i] =
        (out[i] as number) + decay * (Math.sin(TAU * 1250 * t) + 0.5 * Math.sin(TAU * 3110 * t));
    }
  }
  // The second second has the earlier strikes' ringing in it, as the first never would.
  return normalise(out.slice(loop), 0.45);
}

/** A bolt as thick as an arm sliding home, or out: a blow on tons of steel that rings on. */
function bolt(rng: Rng, weight = 1): Float32Array {
  const v = vary(rng, 0.05);
  const out = struck(1.2, [
    [58 * v, 1.2 * weight, 0.09],
    [118 * v, 0.8 * weight, 0.12],
    [287 * v, 0.34, 0.2],
    [431 * v, 0.26, 0.28],
    [733 * v, 0.16, 0.22],
    [1190 * v, 0.1, 0.14],
  ]);
  mixInto(out, envelope(darkening(noise(out.length, rng), 5200, 300, 0.012), 0.0005, 0.03), 1.4);
  return out;
}

/** A lock giving way: a ratchet of ticks as the wheel turns, then a bolt drawn back. */
export function vaultCrack(rng: Rng): Float32Array {
  const out = samples(1.9);
  for (let i = 0; i < 11; i++) {
    const tick = bandpass(noise(samples(0.04).length, rng), 3000 * vary(rng, 0.12), 6);
    mixInto(out, normalise(envelope(tick, 0.0005, 0.007), 1), 0.3 + i * 0.015, after(i * 0.062));
  }
  mixInto(out, bolt(rng), 0.9, after(0.72));
  return normalise(saturate(normalise(out, 1), 1.6), 0.85);
}

/** The vault door: its bolts drawn back one after another, a long groan as it swings, and its stop. */
export function vaultOpen(rng: Rng): Float32Array {
  const out = samples(5.2);
  for (let i = 0; i < 5; i++) mixInto(out, bolt(rng, 0.6), 0.55, after(0.05 + i * 0.13));
  // Tons on a dry hinge: it sticks and slips, faster and slower.
  const groan = samples(3);
  let turn = 0;
  for (let i = 0; i < groan.length; i++) {
    const t = i / groan.length;
    turn += (46 + 34 * Math.sin(Math.PI * t) + 5 * Math.sin(TAU * 5.3 * t)) / SYNTH_RATE;
    groan[i] = (1 - 2 * (turn % 1)) * Math.sin(Math.PI * t) ** 0.7;
  }
  const hinge = bandpass(groan.slice(), 310, 7);
  mixInto(hinge, bandpass(groan.slice(), 820, 12), 0.6);
  mixInto(hinge, lowpass(groan, 140), 0.7);
  mixInto(out, normalise(hinge, 1), 0.5, after(1));
  mixInto(out, bolt(rng, 1.6), 0.9, after(3.95));
  return normalise(saturate(normalise(out, 1), 1.5), 0.9);
}

export function hitTick(): Float32Array {
  const out = samples(0.12);
  mixInto(out, envelope(tone(out.length, 1900), 0.001, 0.025), 1);
  mixInto(out, envelope(tone(out.length, 2850), 0.001, 0.015), 0.5);
  return normalise(out, 0.4);
}

export function hurt(rng: Rng): Float32Array {
  const out = samples(0.35);
  mixInto(out, envelope(sweep(out.length, 160, 60, 0.08), 0.002, 0.08), 1);
  mixInto(out, envelope(lowpass(noise(out.length, rng), 900), 0.001, 0.05), 0.8);
  return normalise(saturate(out, 1.5), 0.7);
}

/** Somebody startled, a quarter of a second: a voice that jumps up and falls, through an open mouth. */
export function shout(rng: Rng): Float32Array {
  const out = samples(0.22);
  let turn = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    turn += ((230 + 130 * Math.sin(Math.PI * Math.min(1, t * 1.3))) * TAU) / SYNTH_RATE;
    // A buzz of harmonics, as vocal cords make.
    out[i] = Math.sin(turn) + 0.6 * Math.sin(2 * turn) + 0.45 * Math.sin(3 * turn);
  }
  mixInto(out, noise(out.length, rng), 0.12);
  const voice = new Float32Array(out.length);
  mixInto(voice, bandpass(out.slice(), 850, 4), 1);
  mixInto(voice, bandpass(out.slice(), 1250, 6), 0.8);
  return normalise(envelope(saturate(voice, 1.4), 0.02, 0.12), 0.6);
}
