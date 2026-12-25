import type { AudioSettings } from '@heist/shared';
import { answerOf, SPACES, type Acoustics, type Space } from './acoustics';
import type { SoundBank } from './SoundBank';
import { SYNTH_RATE, type SoundName } from './synth';

export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface PlayOptions {
  /** Where it happens; omitted, it plays in the listener's head (your own gun, UI chimes). */
  readonly at?: Point;
  /** Beyond this (m) it is not played at all. */
  readonly range?: number;
  /** Full volume within this (m), fading beyond; default the settings' refDistance. Loud things reach further. */
  readonly reach?: number;
  readonly volume?: number;
  /** Playback speed: 1 as made, higher is faster and higher-pitched. */
  readonly rate?: number;
  /** Which variation; omitted, a random one. */
  readonly variation?: number;
  /** So loud that the whole place answers (gunshots); everything else does so a little. */
  readonly echo?: boolean;
  /** Plays this much later (s). */
  readonly delay?: number;
}

/** A sound that keeps playing until stopped: it can be moved, re-pitched and faded. */
export interface LoopHandle {
  move(at: Point): void;
  setRate(rate: number): void;
  setVolume(volume: number): void;
  /** How much of it a roof or a window keeps out, 0 to 1. */
  setMuffled(much: number): void;
  stop(): void;
}

/**
 * What the game needs from audio. GameAudio talks to this, so its rules
 * (what plays when) are tested without a browser's audio stack.
 */
export interface AudioOut {
  play(name: SoundName, options?: PlayOptions): void;
  loop(name: SoundName, options?: PlayOptions): LoopHandle | undefined;
  setListener(at: Point, forward: Point, up: Point): void;
  /** Seconds on the audio clock (the clock sounds are scheduled on). */
  readonly now: number;
  /** The player's volume for a group of sounds, 0–1 (Phase 22.1). */
  setChannelVolume?(channel: Channel, volume: number): void;
}

/** Groups of sounds the player turns up or down: everything, the effects, and the wind. */
export type Channel = 'master' | 'effects' | 'ambience';

/** Which group a sound belongs to. */
export const channelOf = (name: SoundName): Exclude<Channel, 'master'> =>
  AMBIENT.has(name) ? 'ambience' : 'effects';
const AMBIENT: ReadonlySet<SoundName> = new Set([
  'wind',
  'rain',
  'city',
  'birds',
  'crickets',
  'room',
  'murmur',
  'radio-1',
  'radio-2',
  'radio-3',
]);

/** How loud a sound `distance` m away is, 0–1: the inverse-distance fade the panners use. */
export function distanceGain(distance: number, s: AudioSettings, reach = s.refDistance): number {
  const d = Math.max(distance, reach);
  return reach / (reach + s.rolloff * (d - reach));
}

interface Voice {
  readonly ends: number;
  readonly loudness: number;
  readonly source: AudioBufferSourceNode;
}

/** A fade this long (s) when a loop stops or is turned, so nothing clicks. */
const FADE = 0.06;
/** Metres a second: a far shot is seen before it is heard. */
const SPEED_OF_SOUND = 343;
/** Air takes the highs first: this far off (m), only a third of them are left. */
const AIR = 95;
const FULL_BAND = 20_000;
/** What comes through a wall: how bright (Hz), and how much of it. */
const THROUGH_WALL = { tone: 650, gain: 0.45 };
/** How much of an ordinary sound the place around you answers, next to a gunshot. */
const PLAIN_ECHO = 0.3;
/** The loudest that can be added up before it is rounded off, and from where on it is. */
const HEADROOM = 8;
const AS_IS = 0.6;
/** Between two looks at where the listener is and what stands between (s). */
const LOOK_EVERY = 0.25;
/** From one place's echo to the next (s). */
const PLACE_FADE = 0.35;

/**
 * Plays sounds in 3D through Web Audio: from where they happen to each ear, duller with distance
 * and through walls, answered by the street or the room you stand in.
 * Pattern: Facade — Why: the game says "this sound, there"; the panners,
 * filters, echoes, distance cut-off and voice limit stay in here.
 */
export class AudioEngine implements AudioOut {
  private readonly master: GainNode;
  /** What goes into the echo of each kind of place. */
  private readonly places = new Map<Space, GainNode>();
  private readonly echoIn: GainNode;
  private space: Space = 'street';
  private nextLook = 0;
  private readonly buses: Record<Exclude<Channel, 'master'>, GainNode>;
  private mutedNow = false;
  private voices: Voice[] = [];
  private listener: Point = { x: 0, y: 0, z: 0 };
  private volume: number;

  constructor(
    private readonly ctx: AudioContext,
    private readonly bank: SoundBank,
    private readonly settings: AudioSettings,
    private readonly acoustics?: Acoustics,
  ) {
    this.volume = settings.volume;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    // Ten guns at once are louder than a speaker can be: the loudest moments are rounded off. (A
    // compressor would also lift what follows a shot, and take the crack out of it.)
    const limit = ctx.createWaveShaper();
    limit.curve = roundedOff();
    const headroom = ctx.createGain();
    headroom.gain.value = 1 / HEADROOM;
    this.master.connect(headroom);
    headroom.connect(limit);
    limit.connect(ctx.destination);
    // Two buses before the master, so the player can turn the effects and the wind apart.
    this.buses = { effects: ctx.createGain(), ambience: ctx.createGain() };
    for (const bus of Object.values(this.buses)) bus.connect(this.master);
    this.echoIn = ctx.createGain();
    this.echoIn.gain.value = settings.echoSend;
    for (const space of SPACES) {
      const into = ctx.createGain();
      into.gain.value = space === this.space ? 1 : 0;
      const echo = ctx.createConvolver();
      echo.normalize = false;
      const ears = answerOf(space);
      const answer = ctx.createBuffer(2, ears[0].length, SYNTH_RATE);
      ears.forEach((ear, i) => answer.getChannelData(i).set(ear));
      echo.buffer = answer;
      this.echoIn.connect(into);
      into.connect(echo);
      echo.connect(this.buses.effects);
      this.places.set(space, into);
    }
  }

  get now(): number {
    return this.ctx.currentTime;
  }

  get muted(): boolean {
    return this.mutedNow;
  }

  setMuted(muted: boolean): void {
    this.mutedNow = muted;
    this.master.gain.value = muted ? 0 : this.volume;
  }

  setChannelVolume(channel: Channel, volume: number): void {
    const v = Math.max(0, Math.min(1, volume));
    if (channel === 'master') {
      this.volume = this.settings.volume * v;
      this.master.gain.value = this.mutedNow ? 0 : this.volume;
    } else this.buses[channel].gain.value = v;
  }

  play(name: SoundName, options: PlayOptions = {}): void {
    const loudness = this.loudness(options);
    if (loudness <= 0) return;
    const buffer = this.buffer(name, options.variation);
    if (!buffer) return;
    const now = this.ctx.currentTime;
    this.voices = this.voices.filter((v) => v.ends > now);
    if (this.voices.length >= this.settings.maxVoices) {
      // Full: a louder sound takes the quietest one's place; a quieter one is dropped.
      let quietest = 0;
      for (let i = 1; i < this.voices.length; i++)
        if ((this.voices[i] as Voice).loudness < (this.voices[quietest] as Voice).loudness)
          quietest = i;
      const victim = this.voices[quietest] as Voice;
      if (victim.loudness >= loudness) return;
      victim.source.stop();
      this.voices.splice(quietest, 1);
    }
    const { source } = this.chain(buffer, options, name);
    const late = (options.delay ?? 0) + (options.at ? this.metres(options.at) / SPEED_OF_SOUND : 0);
    source.start(now + late);
    const rate = options.rate ?? 1;
    this.voices.push({ ends: now + late + buffer.duration / rate, loudness, source });
  }

  loop(name: SoundName, options: PlayOptions = {}): LoopHandle | undefined {
    const buffer = this.buffer(name, options.variation ?? 0);
    if (!buffer) return undefined;
    const { source, gain, panner, tone, wall } = this.chain(buffer, options, name);
    source.loop = true;
    source.start();
    const ctx = this.ctx;
    let stopped = false;
    let looked = ctx.currentTime;
    return {
      move: (at) => {
        if (!panner) return;
        place(panner, at);
        if (ctx.currentTime - looked < LOOK_EVERY) return;
        looked = ctx.currentTime;
        const heard = this.through(at);
        tone.frequency.setTargetAtTime(heard.tone, looked, FADE * 2);
        wall.gain.setTargetAtTime(heard.gain, looked, FADE * 2);
      },
      setRate: (rate) => source.playbackRate.setTargetAtTime(rate, ctx.currentTime, FADE),
      setVolume: (volume) => gain.gain.setTargetAtTime(volume, ctx.currentTime, FADE),
      setMuffled: (much) =>
        tone.frequency.setTargetAtTime(
          FULL_BAND * (THROUGH_WALL.tone / FULL_BAND) ** Math.max(0, Math.min(1, much)),
          ctx.currentTime,
          FADE * 3,
        ),
      stop: () => {
        if (stopped) return;
        stopped = true;
        gain.gain.setTargetAtTime(0, ctx.currentTime, FADE);
        source.stop(ctx.currentTime + FADE * 5);
      },
    };
  }

  setListener(at: Point, forward: Point, up: Point): void {
    this.listener = at;
    this.answer(at);
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = at.x;
      l.positionY.value = at.y;
      l.positionZ.value = at.z;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
      l.upX.value = up.x;
      l.upY.value = up.y;
      l.upZ.value = up.z;
    } else {
      // Older Safari has only the deprecated setters.
      l.setPosition(at.x, at.y, at.z);
      l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  /** Goes over to the echo of the place the listener has come to. */
  private answer(at: Point): void {
    const now = this.ctx.currentTime;
    if (!this.acoustics || now < this.nextLook) return;
    this.nextLook = now + LOOK_EVERY;
    const space = this.acoustics.spaceAt(at);
    if (space === this.space) return;
    this.space = space;
    for (const [name, into] of this.places)
      into.gain.setTargetAtTime(name === space ? 1 : 0, now, PLACE_FADE);
  }

  private metres(at: Point): number {
    const l = this.listener;
    return Math.hypot(at.x - l.x, at.y - l.y, at.z - l.z);
  }

  /** What air and walls leave of a sound from there. */
  private through(at: Point): { tone: number; gain: number } {
    const air = FULL_BAND * Math.exp(-this.metres(at) / AIR);
    if (!this.acoustics?.walled(this.listener, at)) return { tone: air, gain: 1 };
    return { tone: Math.min(air, THROUGH_WALL.tone), gain: THROUGH_WALL.gain };
  }

  /** How loud the sound will be where the listener is (0 = out of earshot). */
  private loudness(options: PlayOptions): number {
    const volume = options.volume ?? 1;
    if (!options.at) return volume;
    const d = this.metres(options.at);
    if (options.range !== undefined && d > options.range) return 0;
    return volume * distanceGain(d, this.settings, options.reach);
  }

  private buffer(name: SoundName, variation: number | undefined): AudioBuffer | undefined {
    const count = this.bank.variations(name);
    if (count === 0) return undefined;
    return this.bank.get(name, variation ?? Math.floor(Math.random() * count));
  }

  /** source → volume → what air and walls take → (panner) → its bus, and into the echo. */
  private chain(buffer: AudioBuffer, options: PlayOptions, name: SoundName) {
    const ctx = this.ctx;
    const { at } = options;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = options.rate ?? 1;
    const gain = ctx.createGain();
    gain.gain.value = options.volume ?? 1;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    const wall = ctx.createGain();
    const heard = at ? this.through(at) : { tone: FULL_BAND, gain: 1 };
    tone.frequency.value = heard.tone;
    wall.gain.value = heard.gain;
    source.connect(gain);
    gain.connect(tone);
    tone.connect(wall);
    let out: AudioNode = wall;
    let panner: PannerNode | undefined;
    if (at) {
      panner = ctx.createPanner();
      // As each ear hears it: in headphones you can point at what is behind you.
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = options.reach ?? this.settings.refDistance;
      panner.rolloffFactor = this.settings.rolloff;
      panner.maxDistance = options.range ?? 10_000;
      place(panner, at);
      wall.connect(panner);
      out = panner;
    }
    const channel = channelOf(name);
    out.connect(this.buses[channel]);
    let echo: GainNode | undefined;
    if (channel === 'effects' && (at || options.echo)) {
      // The farther off, the more of what you hear is echo: it fades slower than the sound itself.
      echo = ctx.createGain();
      const near = at ? distanceGain(this.metres(at), this.settings, options.reach) : 1;
      echo.gain.value = (options.echo ? 1 : PLAIN_ECHO) * Math.sqrt(near);
      wall.connect(echo);
      echo.connect(this.echoIn);
    }
    source.onended = () => {
      for (const node of [source, gain, tone, wall, panner, echo]) node?.disconnect();
    };
    return { source, gain, panner, tone, wall };
  }
}

/**
 * What comes out for what goes in, up to `HEADROOM` times as loud as a speaker can be: ordinary
 * sounds as they are, louder ones rounded off towards full.
 */
function roundedOff(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 2048 - 1) * HEADROOM;
    const over = Math.max(0, Math.abs(x) - AS_IS);
    const room = 1 - AS_IS;
    curve[i] = Math.sign(x) * (Math.min(Math.abs(x), AS_IS) + room * Math.tanh(over / room));
  }
  return curve;
}

function place(panner: PannerNode, at: Point): void {
  if (panner.positionX) {
    panner.positionX.value = at.x;
    panner.positionY.value = at.y;
    panner.positionZ.value = at.z;
  } else panner.setPosition(at.x, at.y, at.z);
}
