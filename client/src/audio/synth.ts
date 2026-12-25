import { chime, siren, alarm, vaultCrack, vaultOpen, hitTick, hurt, shout } from './synth/alerts';
import { crash, engine, rolling, skid } from './synth/cars';
import { birds, cityHum, crickets, murmur, roomTone } from './synth/city';
import { seeded, SYNTH_RATE, type Rng } from './synth/dsp';
import { station, STATIONS, type StationSpec } from './synth/radio';
import { step, STEP_SURFACES, type StepSurface } from './synth/steps';
import { rain, thunder, wind } from './synth/weather';
import { casing, dryFire, shutter, explosion, gunshot, whizz } from './synth/weapons';

/**
 * Every game sound, made from maths instead of recordings: plain sample
 * arrays (no Web Audio here), so they can be tested anywhere and cost
 * nothing to download. Recordings can take the place of any of them behind
 * the SoundBank interface.
 */
export { SYNTH_RATE, STEP_SURFACES, type StepSurface };

interface Recipe {
  readonly make: (rng: Rng) => Float32Array;
  /** How many variations: repeated sounds (steps, shots) vary so they never sound canned. */
  readonly variants?: number;
  /** Made to repeat seamlessly (engines, wind, sirens, alarms). */
  readonly loops?: boolean;
}

const RECIPES = {
  'step-concrete': { make: (rng) => step('concrete', rng), variants: 6 },
  'step-tile': { make: (rng) => step('tile', rng), variants: 6 },
  'step-metal': { make: (rng) => step('metal', rng), variants: 4 },
  'step-wood': { make: (rng) => step('wood', rng), variants: 6 },
  'step-carpet': { make: (rng) => step('carpet', rng), variants: 4 },
  'step-grass': { make: (rng) => step('grass', rng), variants: 6 },
  'shot-pistol': { make: (rng) => gunshot('pistol', rng), variants: 3 },
  'shot-smg': { make: (rng) => gunshot('smg', rng), variants: 4 },
  'shot-shotgun': { make: (rng) => gunshot('shotgun', rng), variants: 2 },
  'shot-rifle': { make: (rng) => gunshot('rifle', rng), variants: 3 },
  'shot-sniper': { make: (rng) => gunshot('sniper', rng), variants: 2 },
  'dry-fire': { make: dryFire },
  shutter: { make: shutter },
  casing: { make: casing, variants: 4 },
  whizz: { make: whizz, variants: 3 },
  hit: { make: hitTick },
  hurt: { make: hurt, variants: 2 },
  crash: { make: crash, variants: 3 },
  explosion: { make: explosion, variants: 2 },
  skid: { make: skid, loops: true },
  shout: { make: shout },
  cash: { make: () => chime([1318.5, 1760], 0.07, 0.12, 0.4) },
  bank: { make: () => chime([1046.5, 1318.5, 1568, 2093], 0.075, 0.18, 0.8) },
  engine: { make: (rng) => engine(40, 0.5, rng), loops: true },
  'engine-high': { make: (rng) => engine(120, 0.9, rng), loops: true },
  rolling: { make: rolling, loops: true },
  wind: { make: wind, loops: true },
  rain: { make: rain, loops: true },
  thunder: { make: (rng) => thunder(rng, true) },
  'thunder-far': { make: (rng) => thunder(rng, false) },
  city: { make: cityHum, loops: true },
  birds: { make: birds, loops: true },
  crickets: { make: crickets, loops: true },
  room: { make: roomTone, loops: true },
  murmur: { make: murmur, loops: true },
  'radio-1': { make: (rng) => station(STATIONS[0] as StationSpec, rng), loops: true },
  'radio-2': { make: (rng) => station(STATIONS[1] as StationSpec, rng), loops: true },
  'radio-3': { make: (rng) => station(STATIONS[2] as StationSpec, rng), loops: true },
  siren: { make: siren, loops: true },
  alarm: { make: alarm, loops: true },
  'vault-crack': { make: vaultCrack },
  'vault-open': { make: vaultOpen },
} as const satisfies Record<string, Recipe>;

export type SoundName = keyof typeof RECIPES;
export const SOUND_NAMES = Object.keys(RECIPES) as readonly SoundName[];
const recipe = (name: SoundName): Recipe => RECIPES[name];
export const LOOPS: ReadonlySet<SoundName> = new Set(SOUND_NAMES.filter((n) => recipe(n).loops));
export const variantsOf = (name: SoundName): number => recipe(name).variants ?? 1;

const made = new Map<SoundName, readonly Float32Array[]>();

/** Every variation of one sound, the same on every call (seeded by name and variation; made once). */
export function synthesise(name: SoundName): readonly Float32Array[] {
  let list = made.get(name);
  if (!list) {
    const seedBase = [...name].reduce(
      (h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619),
      2166136261,
    );
    list = Array.from({ length: variantsOf(name) }, (_, v) =>
      recipe(name).make(seeded(seedBase + v)),
    );
    made.set(name, list);
  }
  return list;
}

/** What the sound worker sends for each sound it has made. */
export interface MadeSound {
  readonly name: SoundName;
  readonly list: readonly Float32Array[];
}

/** The part of a Worker this needs. */
export type SoundWorker = Pick<Worker, 'addEventListener' | 'terminate'>;

/**
 * Has every sound made on another thread, so that neither the loading screen nor the first click
 * stalls on it. What is asked for before it has arrived is made on the spot.
 */
export function prepareSounds(worker: SoundWorker): void {
  let left = SOUND_NAMES.length;
  worker.addEventListener('message', (e) => {
    const { name, list } = (e as MessageEvent<MadeSound>).data;
    if (!made.has(name)) made.set(name, list);
    if (--left === 0) worker.terminate();
  });
}
