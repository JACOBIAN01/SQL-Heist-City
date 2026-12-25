import { Color, type Camera, type Scene } from 'three';
import { WEATHER_KINDS, type Weather, type WeatherKind, type WeatherSettings } from '@heist/shared';
import { visibility, visibilityIn } from './haze';
import type { LightGrid } from './LightGrid';
import type { Lighting } from './lighting';
import { CLOUDS } from './sky/Clouds';
import { Lightning } from './sky/Lightning';
import { RainDrops, Splashes, type Below } from './sky/Rain';
import { raining, wetness, wetter } from './wetGround';

/** Drops drawn for each one of the `rainDrops` setting. */
const DROPS = 8;
/** Rain and fog grey the sky down; how much of the horizon colour is replaced at full fog. */
const GREY = new Color(0x8a9097);
const STORM_GREY = new Color(0x646b73);
const greyNow = new Color();
const flashNow = new Color();
const GREY_MIX = 0.8;
/** The distance (m) that the fogVisibility setting is a share of. */
const FOG_REACH = 170;
/** How much of the sun the thickest cloud takes, and how much brighter it makes the shade. */
const CLOUD_SHADE = 0.9;
const CLOUD_GLOW = 0.5;

const PINNED: Record<WeatherKind, Weather> = {
  clear: { rain: 0, fog: 0, kind: 'clear' },
  fog: { rain: 0, fog: 1, kind: 'fog' },
  rain: { rain: 0.6, fog: 0.35, kind: 'rain' },
  storm: { rain: 1, fog: 0.6, kind: 'storm' },
};

/** The weather a `?weather=` page address asks for, or the real one when it asks for none. */
export function pinnedWeather(pin: string | null, real: Weather): Weather {
  const kind = WEATHER_KINDS.find((k) => k === pin);
  return kind ? PINNED[kind] : real;
}

/** What the weather needs from the game around it. */
export interface WeatherWorld {
  /** Lamps, so that drops shine in their light. */
  readonly lights?: LightGrid | undefined;
  /** The first thing below a place: there drops land. Without it there are no splashes. */
  readonly below?: Below | undefined;
  /** Plays thunder, 0 to 1 loud; `near` for the sharp crack of a stroke close by. */
  readonly thunder?: (volume: number, near: boolean) => void;
  /** True for players who asked for less motion: soft flashes, no bolts. */
  readonly calm?: () => boolean;
}

/** The colour of the sky in a flash. */
const FLASH = new Color(0.62, 0.72, 1);

/**
 * Rain, fog and lightning (Phases 29.5, 56). Drops, splashes and bolts round the camera, one draw
 * call each, and the haze, the sky and the sun changed to fit. Scenery only: the weather comes
 * from the server clock, so everyone sees the same sky, and nothing here touches gameplay.
 * Pattern: Decorator — Why: it adjusts the lighting after the hour has set it, so the day/night
 * code does not need to know weather exists.
 */
export class WeatherFx {
  readonly drops: RainDrops;
  readonly splashes: Splashes | undefined;
  readonly lightning: Lightning;
  private weather: Weather = { rain: 0, fog: 0, kind: 'clear' };
  private time = 0;
  private begun = false;

  constructor(
    scene: Scene,
    private readonly lighting: Lighting,
    private readonly settings: WeatherSettings,
    private readonly world: WeatherWorld = {},
  ) {
    this.drops = new RainDrops(settings.rainDrops * DROPS, world.lights);
    scene.add(this.drops.mesh);
    if (world.below && settings.rainDrops > 0) {
      this.splashes = new Splashes(world.below, world.lights);
      scene.add(this.splashes.mesh);
    }
    this.lightning = new Lightning((volume, near) => world.thunder?.(volume, near));
    scene.add(this.lightning.bolt);
  }

  /** The weather now (from the match clock). */
  set(weather: Weather): void {
    this.weather = weather;
  }

  /** Call every frame, after the lighting has been applied. `ms` is the match's clock. */
  frame(dt: number, camera: Camera, ms = this.time * 1000): void {
    const { rain, fog } = this.weather;
    this.time += dt;
    const sky = this.lighting.state;
    // Rain washes the fog out of the air: you see its streets, only not their far end.
    const thick = Math.max(fog * (1 - 0.78 * rain), rain * 0.2);
    visibility.value = visibilityIn(thick, FOG_REACH * this.settings.fogVisibility);
    // The sky greys with it, and so does the haze, which takes its colour from the sky.
    const grey = GREY_MIX * Math.max(fog, rain) * (1 - sky.night);
    greyNow.copy(GREY).lerp(STORM_GREY, rain);
    this.lighting.sky.uniform('zenith').copy(sky.zenith).lerp(greyNow, grey);
    this.lighting.sky.uniform('horizon').copy(sky.horizon).lerp(greyNow, grey);
    // Behind clouds there is no sun to speak of: soft light from everywhere, and next to no shadows.
    const cover = Math.max(fog, rain);
    this.lighting.sun.intensity = sky.lightIntensity * (1 - CLOUD_SHADE * cover);
    this.lighting.sky
      .uniform('glow')
      .copy(sky.lightColor)
      .multiplyScalar(1 - cover);
    this.lighting.sky.setStrength(sky.skyLight * (1 + CLOUD_GLOW * cover * (1 - sky.night)));
    // Rain that was there before you came has already wetted the streets.
    wetness.value = this.begun ? wetter(wetness.value, rain, dt) : rain > 0.05 ? 1 : 0;
    this.begun = true;
    raining.value = rain;
    this.drops.update(rain, this.time);
    this.splashes?.update(rain, this.time, dt, camera);
    const flash = this.lightning.update(ms, rain, camera.position, this.world.calm?.() ?? false);
    CLOUDS.flash.value = (0.6 * flash) / sky.exposure;
    if (flash === 0) return;
    // As bright to the eye by night, when it is wide open, as by day.
    for (const part of ['zenith', 'horizon'] as const)
      this.lighting.sky
        .uniform(part)
        .lerp(flashNow.copy(FLASH).multiplyScalar(0.42 / sky.exposure), flash * 0.8);
  }
}
