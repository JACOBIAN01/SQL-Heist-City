// The moves of the crowd, for build-clips.mjs: node street-clips.mjs > street-clips.json
// Every one of them once by a man and once by a woman (`_M`, `_F`). Long recordings are cut to `length`.
const MOVES = {
  Walk: { file: 'walk_neutral_01', speed: 1.4 },
  Walk2: { file: 'walk_neutral_02', speed: 1.4 },
  Stroll: { file: 'walk_stroll_01', speed: 1.1 },
  Hurry: { file: 'walk_fast_01', speed: 1.9 },
  Run: { file: 'run_neutral_01', speed: 3.6 },
  Flee: { file: 'run_fast_01', speed: 5.2 },
  Stand: { file: 'idle_breathe_01' },
  Rest: { file: 'idle_neutral_01' },
  Look: { file: 'idle_look_around_01' },
  Wait: { file: 'idle_waiting_01', start: 3, length: 14 },
  Fidget: { file: 'idle_nervous_01', start: 4, length: 10 },
  Stretch: { file: 'idle_stretch_arms_01' },
  Text: { file: 'cell_phone_textmessage', start: 5, length: 11 },
  Call: { file: 'cell_phone_talk_01', start: 5, length: 14 },
  Talk: { file: 'gestic_talk_neutral_01', start: 2, length: 14 },
  Talk2: { file: 'gestic_talk_neutral_02', start: 2, length: 14 },
  Tell: { file: 'gestic_talk_excited_01', start: 2, length: 12 },
  Listen: { file: 'gestic_listen_neutral_01', start: 2, length: 13 },
  Laugh: { file: 'gestic_laugh_low', start: 1, length: 9 },
  Drink: { file: 'drink_drinking', start: 1, length: 10 },
  Photo: { file: 'take_picture', start: 1, length: 6.5 },
  Sit: { file: 'sit_chair_idle_neutral_01', start: 3, length: 14 },
  SitLook: { file: 'sit_chair_idle_look_around' },
};
const PEOPLE = { M: 'Male_Adult_18.fbx', F: 'Female_Adult_01.fbx' };
const clips = Object.entries(PEOPLE).flatMap(([who, rest]) =>
  Object.entries(MOVES).map(([name, { file, speed, start, length }]) => ({
    name: `${name}_${who}`,
    file: `${who.toLowerCase()}_${file}.fbx`,
    rest,
    ...(speed ? { speed } : {}),
    ...(length ? { loop: true, start, end: start + length } : {}),
  })),
);
console.log(
  JSON.stringify(
    { skeleton: 'skeleton.glb', fps: 15, fingers: false, compact: true, clips },
    undefined,
    2,
  ),
);
