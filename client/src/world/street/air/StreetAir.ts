import { Group } from 'three';
import type { CityLayout } from '@heist/shared';
import type { LightGrid } from '../../../render/LightGrid';
import type { Mark } from '../paint/planPaint';
import { Litter } from './Litter';
import { Steam, steamingLids } from './Steam';

/** What moves in the air of the street: steam from the lids, litter in the wind (59.4). Two draw calls. */
export class StreetAir {
  readonly root = new Group();
  private readonly steam: Steam;
  private readonly litter: Litter;

  constructor(city: CityLayout, paint: readonly Mark[], grid?: LightGrid) {
    this.root.name = 'street-air';
    this.steam = new Steam(steamingLids(paint), grid);
    this.litter = new Litter(city);
    this.root.add(this.steam.mesh, this.litter.mesh);
  }

  /** Once a frame. With `calm` (less motion asked for) the litter stays where it is. */
  update(seconds: number, now: { time: number; night: number; rain: number; calm: boolean }): void {
    this.steam.update(now.time, now.night, now.rain);
    this.litter.update(now.calm ? 0 : seconds, now.rain);
  }
}
