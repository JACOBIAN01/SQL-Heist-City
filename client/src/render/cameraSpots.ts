import { VehicleFlag, type VehicleWire, type WeatherKind } from '@heist/shared';

/** A place to stand, an hour and a sky: enough to take the same picture again next month. */
export interface CameraSpot {
  readonly name: string;
  /** Where the player stands: x, z, feet height, yaw (0 looks along −z). */
  readonly at: readonly [x: number, z: number, y: number, yaw: number];
  readonly hour: number;
  readonly weather: WeatherKind;
  /** `flags: 0` is a parked car. */
  readonly cars?: readonly SpotCar[];
}

/** A car in the picture; everything not said is as in a car that drives along. */
export type SpotCar = Pick<VehicleWire, 'kind' | 'x' | 'z' | 'yaw'> &
  Partial<Pick<VehicleWire, 'variant' | 'flags' | 'speed' | 'hp' | 'driver'>>;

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
  {
    name: 'traffic',
    at: [-31, 40, 0, 0.15],
    hour: 21,
    weather: 'clear',
    cars: [
      { kind: 'sedan', x: -29.5, z: 28, yaw: 0, variant: 0 },
      { kind: 'suv', x: -34.5, z: 14, yaw: Math.PI, speed: 8 },
      { kind: 'sedan', x: -29.5, z: 4, yaw: 0, variant: 3, flags: VehicleFlag.Siren, speed: 9 },
      { kind: 'sports', x: -34.5, z: -14, yaw: Math.PI, speed: 8 },
      { kind: 'sedan', x: -36.5, z: 32, yaw: 0, variant: 1, flags: 0 },
    ],
  },
  {
    name: 'cars',
    at: [-27.4, 30, 0, 0.25],
    hour: 15,
    weather: 'clear',
    cars: [
      { kind: 'sports', x: -30.5, z: 25.6, yaw: 2.5, variant: 0 },
      { kind: 'sedan', x: -34, z: 27, yaw: -0.6, variant: 3, flags: VehicleFlag.Siren },
      { kind: 'suv', x: -28.4, z: 20, yaw: 2.2, variant: 1 },
      { kind: 'sedan', x: -34.4, z: 20.4, yaw: 2.6, variant: 2, hp: 12 },
      { kind: 'sedan', x: -29, z: 13.4, yaw: -0.7, variant: 7, flags: 0 },
      { kind: 'motorbike', x: -31.6, z: 21.6, yaw: 1.9 },
      { kind: 'sports', x: -34.4, z: 13, yaw: 0.6, variant: 1, hp: 0, flags: VehicleFlag.Wreck },
    ],
  },
  { name: 'shops', at: [-97, 106, 0, 3.4], hour: 20.5, weather: 'clear' },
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

/** The cars of a view as the server would send them. */
export function spotCars(spot: CameraSpot): VehicleWire[] {
  return (spot.cars ?? []).map((car, i) => ({
    id: i + 1,
    variant: 0,
    y: 0,
    vy: 0,
    steer: 0,
    speed: 0,
    driver: 0,
    slide: 0,
    hp: 100,
    flags: VehicleFlag.Traffic,
    ...car,
    ...(car.flags ? { flags: car.flags | VehicleFlag.Traffic } : {}),
  }));
}
