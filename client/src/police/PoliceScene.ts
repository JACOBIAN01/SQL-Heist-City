import type { Scene } from 'three';
import type { JsonServerMessage, PoliceMessage, VehicleWire } from '@heist/shared';
import type { I18n } from '../i18n/I18n';
import type { Marker } from '../ui/minimap/minimapModel';
import { PoliceStars } from '../ui/hud/PoliceStars';
import { ArrestView } from './ArrestView';
import { Helicopters } from './Helicopters';
import type { LightGrid } from '../render/LightGrid';
import type { SkyWay } from './SkyWay';
import { SirenLights } from './SirenLights';
import { SpikeArt } from './SpikeArt';

export interface PoliceDeps {
  readonly skyWay: () => SkyWay;
  readonly toast: (text: string) => void;
  /** Where the rotor is heard, undefined when nothing flies. */
  readonly rotor: (
    at: { readonly x: number; readonly y: number; readonly z: number } | undefined,
  ) => void;
}

/**
 * The police as you see them (Phase 44): stars, the area they search, lights, spikes, helicopters,
 * and being arrested.
 * Pattern: Facade — Why: the game loop hands over messages and a frame; which of the six views
 * cares is settled in here.
 */
export class PoliceScene {
  readonly stars: PoliceStars;
  readonly arrest: ArrestView;
  readonly helicopters: Helicopters;
  readonly lights: SirenLights;
  readonly spikes: SpikeArt;
  private area: PoliceMessage['area'];

  constructor(
    scene: Scene,
    private readonly i18n: I18n,
    private readonly deps: PoliceDeps,
  ) {
    this.stars = new PoliceStars(i18n);
    this.arrest = new ArrestView(i18n);
    this.helicopters = new Helicopters(scene, deps.skyWay);
    this.lights = new SirenLights(scene);
    this.spikes = new SpikeArt(scene);
  }

  /** Whether the police are after you. */
  wanted = false;

  /** True when the message was about the police. */
  handle(message: JsonServerMessage): boolean {
    switch (message.t) {
      case 'police':
        this.stars.update(message);
        this.wanted = message.stars > 0;
        this.area = message.stars > 0 ? message.area : undefined;
        return true;
      case 'witness':
        this.deps.toast(this.i18n.t('wanted.witness'));
        return true;
      case 'arrest':
        this.arrest.update(message);
        return true;
      case 'spikes':
        this.spikes.show(message.strips);
        return true;
      case 'helicopters':
        this.helicopters.report(message.list);
        return true;
      default:
        return false;
    }
  }

  /** The area they search, for the maps. */
  markers(): Marker[] {
    const { area } = this;
    return area
      ? [{ kind: 'search', id: 'search', x: area.x, z: area.z, radius: area.radius, pinned: false }]
      : [];
  }

  /** The light of sirens and searchlights on the street. */
  shine(into: LightGrid, dark: number): void {
    this.lights.shine(into, dark);
    this.helicopters.shine(into, dark);
  }

  update(
    cars: Iterable<VehicleWire>,
    listener: { readonly x: number; readonly y: number; readonly z: number },
    dtSeconds: number,
  ): void {
    this.lights.update(cars, dtSeconds);
    this.helicopters.update(dtSeconds);
    this.deps.rotor(this.helicopters.nearest(listener));
  }
}
