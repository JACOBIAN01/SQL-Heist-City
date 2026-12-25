import type { AudioSettings } from '@heist/shared';
import {
  AudioEngine,
  type Channel,
  type AudioOut,
  type LoopHandle,
  type PlayOptions,
  type Point,
} from './AudioEngine';
import { SynthSoundBank } from './SoundBank';
import type { Acoustics } from './acoustics';
import { SYNTH_RATE, type SoundName } from './synth';

/** Remembered mute choice (a per-browser convenience). */
const MUTE_KEY = 'heist:muted';

/**
 * Browsers only allow sound after the player has clicked or pressed a key.
 * Pattern: Proxy — Why: the game can report sounds from the first frame;
 * until the first gesture they go nowhere, then the real engine takes over.
 * It is built behind the loading screen (`prepare`): done on the first click
 * it stopped the picture for up to a second.
 */
export class GestureAudio implements AudioOut {
  private engine: AudioEngine | undefined;
  /** Built, but not heard before the first gesture. */
  private waiting: AudioEngine | undefined;
  private ctx: AudioContext | undefined;
  private mutedNow: boolean;
  private readonly channels: Record<Channel, number> = { master: 1, effects: 1, ambience: 1 };

  constructor(
    private readonly settings: AudioSettings,
    private readonly createContext: () => AudioContext = () =>
      new AudioContext({ sampleRate: SYNTH_RATE }),
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = safeStorage(),
    startMuted = false,
    private readonly acoustics?: Acoustics,
  ) {
    this.mutedNow = startMuted || readMuted(storage);
  }

  /** Call from a click or key press. Safe to call on every one. */
  start(): void {
    this.prepare();
    this.engine ??= this.waiting;
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
  }

  /** Builds all that sound needs, without a sound; `start` does it too if this was not called. */
  prepare(): void {
    if (this.ctx) return;
    try {
      this.ctx = this.createContext();
    } catch (error) {
      console.warn('no audio in this browser', error);
      return;
    }
    const engine = (this.waiting = new AudioEngine(
      this.ctx,
      new SynthSoundBank(this.ctx),
      this.settings,
      this.acoustics,
    ));
    engine.setMuted(this.mutedNow);
    for (const [channel, volume] of Object.entries(this.channels))
      engine.setChannelVolume(channel as Channel, volume);
  }

  get started(): boolean {
    return this.engine !== undefined;
  }

  get muted(): boolean {
    return this.mutedNow;
  }

  toggleMute(): boolean {
    this.mutedNow = !this.mutedNow;
    this.waiting?.setMuted(this.mutedNow);
    try {
      this.storage?.setItem(MUTE_KEY, this.mutedNow ? '1' : '0');
    } catch {
      // Storage blocked: the choice lasts for this visit only.
    }
    return this.mutedNow;
  }

  /** The player's volume for a group of sounds; kept for when sound starts. */
  setChannelVolume(channel: Channel, volume: number): void {
    this.channels[channel] = volume;
    this.waiting?.setChannelVolume(channel, volume);
  }

  get now(): number {
    return this.engine?.now ?? 0;
  }

  play(name: SoundName, options?: PlayOptions): void {
    this.engine?.play(name, options);
  }

  loop(name: SoundName, options?: PlayOptions): LoopHandle | undefined {
    return this.engine?.loop(name, options);
  }

  setListener(at: Point, forward: Point, up: Point): void {
    this.engine?.setListener(at, forward, up);
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function readMuted(storage: Pick<Storage, 'getItem'> | undefined): boolean {
  try {
    return storage?.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}
