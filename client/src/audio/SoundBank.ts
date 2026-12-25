import { SOUND_NAMES, SYNTH_RATE, synthesise, variantsOf, type SoundName } from './synth';

/** The part of an AudioContext a bank needs to turn samples into playable buffers. */
export interface BufferFactory {
  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer;
}

/**
 * Where sounds come from.
 * Pattern: Strategy — Why: the sounds are generated in code; real
 * recordings can take their place as another bank (decoding files)
 * without anything that plays sounds changing.
 */
export interface SoundBank {
  /** One variation of a sound (wrapping around), or undefined if the bank has none. */
  get(name: SoundName, variation: number): AudioBuffer | undefined;
  variations(name: SoundName): number;
}

/** Every sound made in code (see synth.ts), put into a buffer the first time it is played. */
export class SynthSoundBank implements SoundBank {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly names: ReadonlySet<SoundName>;

  constructor(
    private readonly factory: BufferFactory,
    names: readonly SoundName[] = SOUND_NAMES,
  ) {
    this.names = new Set(names);
  }

  get(name: SoundName, variation: number): AudioBuffer | undefined {
    const count = this.variations(name);
    if (!count) return undefined;
    const which = ((variation % count) + count) % count;
    const key = `${name}/${which}`;
    let buffer = this.buffers.get(key);
    if (!buffer) {
      const pcm = synthesise(name)[which] as Float32Array;
      buffer = this.factory.createBuffer(1, pcm.length, SYNTH_RATE);
      buffer.getChannelData(0).set(pcm);
      this.buffers.set(key, buffer);
    }
    return buffer;
  }

  variations(name: SoundName): number {
    return this.names.has(name) ? variantsOf(name) : 0;
  }
}
