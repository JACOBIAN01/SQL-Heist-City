import {
  SYNTH_RATE,
  type Rng,
  noise,
  highpass,
  envelope,
  sweep,
  tone,
  mixInto,
  normalise,
} from './dsp';

/** One radio station's tune (Phase 29.7): tempo, key, a chord for each bar and the drum pattern. */
export interface StationSpec {
  readonly bpm: number;
  readonly root: number;
  /** Semitones above the root for the three notes of each bar's chord. */
  readonly chords: readonly (readonly [number, number, number])[];
  /** Sixteen steps a bar: x = hit. */
  readonly kick: string;
  readonly hat: string;
  /** Lead notes are every `lead` steps (2 = eighths); 0 for none. */
  readonly lead: number;
  /** Bass plays on these steps. */
  readonly bass: string;
}

export const STATIONS: readonly StationSpec[] = [
  // Heist FM: driving minor pop.
  {
    bpm: 128,
    root: 110,
    chords: [
      [0, 3, 7],
      [8, 12, 15],
      [5, 8, 12],
      [10, 14, 17],
    ],
    kick: 'x...x...x...x...',
    hat: '..x...x...x...x.',
    lead: 2,
    bass: 'x..xx..xx..xx.x.',
  },
  // Query Hits: slow, swung and low.
  {
    bpm: 84,
    root: 98,
    chords: [
      [0, 4, 7],
      [5, 9, 12],
      [7, 11, 14],
      [5, 9, 12],
    ],
    kick: 'x.....x...x.....',
    hat: 'x.x.x.x.x.x.x.x.',
    lead: 4,
    bass: 'x.......x.x.....',
  },
  // Night Shift: fast and bright, no lead.
  {
    bpm: 150,
    root: 123.5,
    chords: [
      [0, 7, 12],
      [3, 10, 15],
      [5, 12, 17],
      [7, 14, 19],
    ],
    kick: 'x..x..x...x..x..',
    hat: 'xxxxxxxxxxxxxxxx',
    lead: 1,
    bass: 'x.x.x.x.x.x.x.x.',
  },
];

const semitone = (root: number, n: number): number => root * 2 ** (n / 12);

/** A short looping tune: kick, hats, bass, a chord pad and an arpeggio, four bars long. */
export function station(spec: StationSpec, rng: Rng): Float32Array {
  const stepSeconds = 60 / spec.bpm / 4;
  const stepLen = Math.round(stepSeconds * SYNTH_RATE);
  const bars = spec.chords.length;
  const out = new Float32Array(stepLen * 16 * bars);
  for (let bar = 0; bar < bars; bar++) {
    const chord = spec.chords[bar] as readonly [number, number, number];
    for (let step = 0; step < 16; step++) {
      const at = (bar * 16 + step) * stepLen;
      if (spec.kick[step] === 'x')
        mixInto(out, envelope(sweep(stepLen * 3, 140, 45, 0.06), 0.002, 0.09), 0.9, at);
      if (spec.hat[step] === 'x')
        mixInto(out, envelope(highpass(noise(stepLen * 2, rng), 6000), 0.001, 0.02), 0.25, at);
      if (spec.bass[step] === 'x')
        mixInto(
          out,
          envelope(tone(stepLen * 3, semitone(spec.root / 2, chord[0])), 0.004, 0.12),
          0.7,
          at,
        );
      if (spec.lead > 0 && step % spec.lead === 0) {
        const note = chord[(bar * 16 + step) % 3] as number;
        mixInto(
          out,
          envelope(tone(stepLen * 4, semitone(spec.root * 2, note)), 0.004, 0.09),
          0.3,
          at,
        );
      }
    }
    // The pad holds the chord for the whole bar, softly.
    const pad = new Float32Array(stepLen * 16);
    for (const n of chord) mixInto(pad, tone(pad.length, semitone(spec.root, n)), 0.12);
    for (let i = 0; i < pad.length; i++)
      pad[i] = (pad[i] as number) * Math.min(1, i / 400, (pad.length - i) / 400);
    mixInto(out, pad, 1, bar * 16 * stepLen);
  }
  return normalise(out, 0.5);
}
