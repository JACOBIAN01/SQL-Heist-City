import type { AnimationClip, KeyframeTrack } from 'three';

/** Whose recordings a body moves by. */
export type Sex = 'M' | 'F';

interface MoveSpec {
  /** The recording for the crowd, by a man (`_M`) and a woman (`_F`). */
  readonly own?: string;
  /** The clip everybody has: when the recordings have not come, and for bodies made without them. */
  readonly shared: string;
  readonly loop?: false;
  /** Metres a second its feet cover; it is played faster or slower to match. */
  readonly speed?: number;
}

/** What a passer-by can be seen doing. */
export const MOVES = {
  stand: { own: 'Stand', shared: 'Idle_Loop' },
  rest: { own: 'Rest', shared: 'Idle_Loop' },
  look: { own: 'Look', shared: 'Idle_Loop' },
  wait: { own: 'Wait', shared: 'Idle_Loop' },
  fidget: { own: 'Fidget', shared: 'Idle_Loop' },
  stretch: { own: 'Stretch', shared: 'Idle_Loop' },
  text: { own: 'Text', shared: 'Idle_Loop' },
  call: { own: 'Call', shared: 'Idle_Loop' },
  drink: { own: 'Drink', shared: 'Idle_Loop' },
  photo: { own: 'Photo', shared: 'Idle_Loop' },
  talk: { own: 'Talk', shared: 'Idle_Loop' },
  chat: { own: 'Talk2', shared: 'Idle_Loop' },
  tell: { own: 'Tell', shared: 'Idle_Loop' },
  listen: { own: 'Listen', shared: 'Idle_Loop' },
  laugh: { own: 'Laugh', shared: 'Idle_Loop' },
  seated: { own: 'Sit', shared: 'Crouch_Idle_Loop' },
  seatedLook: { own: 'SitLook', shared: 'Crouch_Idle_Loop' },
  walk: { own: 'Walk', shared: 'Walk_Loop', speed: 1.4 },
  walk2: { own: 'Walk2', shared: 'Walk_Loop', speed: 1.4 },
  stroll: { own: 'Stroll', shared: 'Walk_Loop', speed: 1.1 },
  hurry: { own: 'Hurry', shared: 'Walk_Loop', speed: 1.9 },
  jog: { own: 'Run', shared: 'Jog_Fwd_Loop', speed: 3.6 },
  run: { own: 'Flee', shared: 'Sprint_Loop', speed: 5.2 },
  down: { shared: 'Death01', loop: false },
  /** At the wheel: all that shows is head, shoulders and arms. */
  sit: { shared: 'Crouch_Idle_Loop' },
} as const satisfies Readonly<Record<string, MoveSpec>>;
export type Move = keyof typeof MOVES;
export const MOVE_NAMES = Object.keys(MOVES) as Move[];
/** The metres a second a move's feet cover; 0 for those that stay where they are. */
export const paceOf = (move: Move): number => (MOVES[move] as MoveSpec).speed ?? 0;

/**
 * A better seat, for people who have it: hands on the wheel instead of elbows through the door. It was
 * made for a high chair, so it goes this much (m) lower, or the head would be in the roof. Then the
 * legs are folded up to the `floor` (m above the road), or the feet would hang out below the car.
 */
export const SEAT = { clip: 'Driving_Loop', lower: 0.42, floor: 0.32 } as const;

/** Poses kept for each second of a move. Between two of them the shader goes half and half. */
const PER_SECOND = 15;

/** Where a move's poses are among all of them. */
export interface MoveFrames {
  readonly start: number;
  readonly count: number;
  readonly seconds: number;
  readonly loop: boolean;
}

interface SampledMove extends MoveFrames {
  /** How far (m) the whole body is lowered. */
  readonly lower: number;
  /** Per bone, its turns (x, y, z, w) and places (x, y, z) pose by pose, where the recording has them. */
  readonly turns: ReadonlyMap<string, Float32Array>;
  readonly places: ReadonlyMap<string, Float32Array>;
}

/** Every move, read off its recording at even steps. */
export interface MoveSamples {
  readonly moves: Readonly<Record<Move, SampledMove>>;
  /** Poses in all. */
  readonly rows: number;
}

type Clips = ReadonlyMap<string, AnimationClip>;
const made = new WeakMap<Clips, Partial<Record<Sex, MoveSamples>>>();

/**
 * The moves of one sex, as numbers any body can be posed by.
 * Pattern: Flyweight — Why: a dozen bodies share the same recordings; reading a clip is the slow
 * part, so it is done once for all of them.
 */
export function sampleMoves(clips: Clips, sex: Sex): MoveSamples {
  const known = made.get(clips) ?? {};
  made.set(clips, known);
  return (known[sex] ??= read(clips, sex));
}

function read(clips: Clips, sex: Sex): MoveSamples {
  const moves = {} as Record<Move, SampledMove>;
  let start = 0;
  for (const name of MOVE_NAMES) {
    const spec: MoveSpec = MOVES[name];
    const seat = name === 'sit' ? clips.get(SEAT.clip) : undefined;
    const clip =
      seat ?? (spec.own ? clips.get(`${spec.own}_${sex}`) : undefined) ?? clips.get(spec.shared);
    const loop = spec.loop ?? true;
    // A single pose lasts no time at all, and playing it divides by this.
    const seconds = clip?.duration || 1;
    const still = name === 'sit' || !clip?.duration;
    const count = still ? 1 : Math.max(2, Math.round(seconds * PER_SECOND));
    // A loop's last pose is its first again; a fall ends on its last.
    const at = (f: number) => (f / (loop ? count : count - 1)) * seconds;
    const turns = new Map<string, Float32Array>();
    const places = new Map<string, Float32Array>();
    for (const track of clip?.tracks ?? []) {
      const dot = track.name.lastIndexOf('.');
      const into = { quaternion: turns, position: places }[track.name.slice(dot + 1)];
      into?.set(track.name.slice(0, dot), valuesAt(track, count, still ? () => 0 : at));
    }
    moves[name] = { start, count, seconds, loop, lower: seat ? SEAT.lower : 0, turns, places };
    start += count;
  }
  return { moves, rows: start };
}

function valuesAt(
  track: KeyframeTrack,
  count: number,
  at: (frame: number) => number,
): Float32Array {
  const size = track.getValueSize();
  const out = new Float32Array(count * size);
  // three.js gives every track one of these; its types leave it out.
  const { createInterpolant } = track as unknown as {
    createInterpolant(result: Float32Array): { evaluate(t: number): ArrayLike<number> };
  };
  const reader = createInterpolant.call(track, new Float32Array(size));
  for (let f = 0; f < count; f++) out.set(Array.from(reader.evaluate(at(f))), f * size);
  return out;
}
