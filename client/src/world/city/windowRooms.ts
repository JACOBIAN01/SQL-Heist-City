/** Share of the rooms with a light on, hour by hour: people come home, and go to bed. */
const AWAKE: readonly (readonly [hour: number, share: number])[] = [
  [0, 0.3],
  [2, 0.14],
  [5, 0.12],
  [7, 0.4],
  [9, 0.3],
  [16, 0.35],
  [19, 0.72],
  [22, 0.6],
  [24, 0.3],
];

export function roomsAwake(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const i = AWAKE.findIndex(([at]) => at > h);
  const [h0, s0] = AWAKE[i - 1] ?? [0, 0];
  const [h1, s1] = AWAKE[i] ?? [24, 0];
  return s0 + ((s1 - s0) * (h - h0)) / (h1 - h0);
}
