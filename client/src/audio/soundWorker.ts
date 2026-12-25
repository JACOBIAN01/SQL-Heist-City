import { SOUND_NAMES, synthesise, type MadeSound } from './synth';

// A thread of its own that makes every sound once, and hands each over as soon as it is done.
const post = postMessage as (message: MadeSound, transfer: Transferable[]) => void;
for (const name of SOUND_NAMES) {
  const list = synthesise(name);
  post(
    { name, list },
    list.map((pcm) => pcm.buffer as ArrayBuffer),
  );
}
