import { Color, Vector3 } from 'three';

/** Everything the scene's light, fog and sky need at one hour of the day. */
export interface SkyState {
  readonly hour: number;
  /** Unit vector toward the sun, which may be below the horizon (for the sky's sun disc). */
  readonly sunDirection: Vector3;
  /** Unit vector toward the light that casts shadows: the sun by day, the moon by night. */
  readonly lightDirection: Vector3;
  readonly lightColor: Color;
  readonly lightIntensity: number;
  /** What the ground throws back up into the shade. */
  readonly groundColor: Color;
  /** How strongly the sky lights what the sun does not reach. */
  readonly skyLight: number;
  /** How far the camera's eye is open. */
  readonly exposure: number;
  readonly zenith: Color;
  readonly horizon: Color;
  readonly fogNear: number;
  readonly fogFar: number;
  /** 0 by day, 1 at night: lit windows glow, the sun disc gives way to stars. */
  readonly night: number;
}

interface Key {
  readonly hour: number;
  readonly zenith: number;
  readonly horizon: number;
  readonly light: number;
  readonly lightIntensity: number;
  readonly ground: number;
  readonly skyLight: number;
  readonly exposure: number;
  readonly night: number;
}

/**
 * The day, as a few keyframes blended in between. Nights stay bright enough
 * to play (moonlight plus a blue ambient); dawn and dusk get the warm light.
 * The game's look (39.9): sunlit and warm by day, a long golden afternoon
 * from 16:00, an orange sunset and a pink-violet dusk before the night.
 */
const KEYS: readonly Key[] = [
  {
    hour: 0,
    zenith: 0x050a18,
    horizon: 0x161e36,
    light: 0x8fa6d6,
    lightIntensity: 0.9,
    ground: 0x0f0f16,
    skyLight: 6,
    exposure: 1.7,
    night: 1,
  },
  {
    hour: 5,
    zenith: 0x0b1430,
    horizon: 0x2c2a44,
    light: 0x8fa6d6,
    lightIntensity: 0.8,
    ground: 0x15131a,
    skyLight: 5.5,
    exposure: 1.7,
    night: 1,
  },
  {
    hour: 6.5,
    zenith: 0x3a5a8c,
    horizon: 0xffa46a,
    light: 0xffb878,
    lightIntensity: 2.6,
    ground: 0x3a2e28,
    skyLight: 1.4,
    exposure: 1.15,
    night: 0.4,
  },
  {
    hour: 9,
    zenith: 0x5a8ccc,
    horizon: 0xc8cfd2,
    light: 0xfff0d0,
    lightIntensity: 4.2,
    ground: 0x52463a,
    skyLight: 1.15,
    exposure: 0.95,
    night: 0,
  },
  {
    hour: 13,
    zenith: 0x4a86cc,
    horizon: 0xb4cadc,
    light: 0xfff8ec,
    lightIntensity: 4.6,
    ground: 0x524638,
    skyLight: 1.2,
    exposure: 0.92,
    night: 0,
  },
  {
    hour: 16,
    zenith: 0x5383c0,
    horizon: 0xe8d2b0,
    light: 0xffe0a8,
    lightIntensity: 4.4,
    ground: 0x56463a,
    skyLight: 1.2,
    exposure: 0.95,
    night: 0,
  },
  {
    hour: 17.5,
    zenith: 0x4f6fae,
    horizon: 0xf6b67a,
    light: 0xffbe78,
    lightIntensity: 3.8,
    ground: 0x4e3a30,
    skyLight: 1.4,
    exposure: 1.02,
    night: 0,
  },
  {
    hour: 18.5,
    zenith: 0x3a3c78,
    horizon: 0xff8a52,
    light: 0xff9050,
    lightIntensity: 2.4,
    ground: 0x3e2a28,
    skyLight: 1.6,
    exposure: 1.2,
    night: 0.45,
  },
  {
    hour: 19.3,
    zenith: 0x221f4a,
    horizon: 0xc8546a,
    light: 0xc08ab0,
    lightIntensity: 1.2,
    ground: 0x1c1620,
    skyLight: 2.8,
    exposure: 1.45,
    night: 0.8,
  },
  {
    hour: 20,
    zenith: 0x0d1430,
    horizon: 0x2a2440,
    light: 0x8fa6d6,
    lightIntensity: 0.9,
    ground: 0x121016,
    skyLight: 6,
    exposure: 1.7,
    night: 1,
  },
  {
    hour: 24,
    zenith: 0x050a18,
    horizon: 0x161e36,
    light: 0x8fa6d6,
    lightIntensity: 0.9,
    ground: 0x0f0f16,
    skyLight: 6,
    exposure: 1.7,
    night: 1,
  },
];

/** The shadow-casting light never drops below this elevation: a sun at the horizon would make endless shadows. */
const MIN_ELEVATION = 0.25;
/** Tilt of the sun's path toward the south, so noon shadows are not straight down. */
const PATH_TILT = 0.35;
const FOG_DAY = { near: 60, far: 170 } as const;
const FOG_NIGHT = { near: 45, far: 150 } as const;

const color = (a: number, b: number, t: number) => new Color(a).lerp(new Color(b), t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The sky at an hour (0–24). Pure: the same hour always gives the same sky,
 * so tests can pin it and every client agrees.
 */
export function skyAt(hour: number): SkyState {
  const h = ((hour % 24) + 24) % 24;
  const i = Math.max(0, KEYS.findIndex((k) => k.hour > h) - 1);
  const a = KEYS[i] ?? (KEYS[0] as Key);
  const b = KEYS[i + 1] ?? a;
  const t = b.hour === a.hour ? 0 : (h - a.hour) / (b.hour - a.hour);

  // The sun rises in the east at 6, peaks at noon, sets in the west at 18.
  const angle = ((h - 6) / 12) * Math.PI;
  const sunDirection = new Vector3(Math.cos(angle), Math.sin(angle), PATH_TILT).normalize();
  // By night the moon (opposite the sun) casts the shadows.
  const up = sunDirection.y >= 0 ? sunDirection.clone() : sunDirection.clone().negate();
  up.y = Math.max(MIN_ELEVATION, up.y);
  const night = lerp(a.night, b.night, t);
  return {
    hour: h,
    sunDirection,
    lightDirection: up.normalize(),
    lightColor: color(a.light, b.light, t),
    lightIntensity: lerp(a.lightIntensity, b.lightIntensity, t),
    groundColor: color(a.ground, b.ground, t),
    skyLight: lerp(a.skyLight, b.skyLight, t),
    exposure: lerp(a.exposure, b.exposure, t),
    zenith: color(a.zenith, b.zenith, t),
    horizon: color(a.horizon, b.horizon, t),
    fogNear: lerp(FOG_DAY.near, FOG_NIGHT.near, night),
    fogFar: lerp(FOG_DAY.far, FOG_NIGHT.far, night),
    night,
  };
}
