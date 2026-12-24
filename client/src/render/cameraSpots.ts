import type { WeatherKind } from '@heist/shared';

/** A place to stand, an hour and a sky: enough to take the same picture again next month. */
export interface CameraSpot {
  readonly name: string;
  /** Where the player stands: x, z, feet height, yaw (0 looks along −z). */
  readonly at: readonly [x: number, z: number, y: number, yaw: number];
  readonly hour: number;
  readonly weather: WeatherKind;
}

/**
 * The views the look of the game is judged by (Phase 53.2). `?view=<name>` opens one; `npm run look`
 * photographs and times them all. The default city never changes, so neither do they.
 */
export const CAMERA_SPOTS: readonly CameraSpot[] = [
  { name: 'street', at: [-32, 20, 0, 0], hour: 11, weather: 'clear' },
  { name: 'junction', at: [-104, 99.5, 0.2, -1.2], hour: 16, weather: 'clear' },
  { name: 'golden', at: [-32, 20, 0, 0], hour: 17.5, weather: 'clear' },
  { name: 'lowsun', at: [-20, 92, 0, 1.8], hour: 17, weather: 'clear' },
  { name: 'night', at: [-96, 60, 0, 0.4], hour: 22, weather: 'clear' },
  { name: 'storm', at: [-32, 60, 0, 0.3], hour: 14, weather: 'storm' },
  { name: 'wetnight', at: [-32, 60, 0, 0.3], hour: 22, weather: 'rain' },
  { name: 'lobby', at: [12, 14, 0, 0.6], hour: 16, weather: 'clear' },
  { name: 'hill', at: [0, -262, 18, 3.3], hour: 15, weather: 'clear' },
  { name: 'pier', at: [60, 236, 0.5, 0], hour: 11, weather: 'clear' },
];

/** What the page address says about where to stand; a named view fills in what it leaves out. */
export function applyCameraSpot(params: URLSearchParams): CameraSpot | undefined {
  const spot = CAMERA_SPOTS.find((s) => s.name === params.get('view'));
  if (!spot) return undefined;
  const fill = (key: string, value: string) => {
    if (!params.has(key)) params.set(key, value);
  };
  const [x, z, y, yaw] = spot.at;
  fill('at', [x, z, y, yaw].join(','));
  fill('hour', String(spot.hour));
  fill('weather', spot.weather);
  return spot;
}
