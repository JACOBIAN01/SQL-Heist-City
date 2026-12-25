import type { Scene } from 'three';
import {
  VehicleFlag,
  type AtmosphereSettings,
  type CityLayout,
  type GameEvent,
  type Vec3,
  type VehicleSettings,
  type VehicleWire,
} from '@heist/shared';
import type { BakedPedestrian } from './bakePedestrian';
import { CrowdModel, type CrowdCar } from './CrowdModel';
import { StreetProps } from '../street/StreetProps';
import { placesIn } from './places';
import { CrowdRenderer, type SeatedDriver } from './CrowdRenderer';

/** Seat of the driver, from the middle of the car: to the left and toward the front (m). */
const SEAT_LEFT = 0.36;
const SEAT_FRONT = 0.1;
/** A car this slow (m/s) is no danger and not worth asking about. */
const MOVING = 3;

export interface StreetLifeDeps {
  /** See StreetProps. */
  readonly realLight?: boolean;
  readonly settings: () => AtmosphereSettings['crowd'];
  readonly vehicles: VehicleSettings;
  /** Every car as it is drawn now. */
  readonly cars: () => Iterable<VehicleWire>;
  /** Where a player stands and looks, as drawn; undefined when out of sight. */
  readonly playerAt: (id: number) => { at: Vec3; yaw: number } | undefined;
  /** Whether this driver is the police. */
  readonly isOfficer: (id: number) => boolean;
  readonly onShout: (x: number, z: number) => void;
  /** A car sent a lamp, a bench or a stall flying. */
  readonly onKnock: (x: number, z: number) => void;
}

/**
 * The street itself and its people: on the sidewalks, at the wheel of passing cars, and on the road when
 * somebody takes that car from them. Each client makes its own from what it sees happen.
 * Pattern: Facade — Why: the game loop passes on events and a viewer; that a crowd, its drawing,
 * the traffic's drivers and the street furniture are separate things is settled in here.
 */
export class StreetLife {
  readonly crowd: CrowdModel;
  readonly art: CrowdRenderer;
  /** Lamps, trees, benches, stalls and shopfronts. */
  readonly props: StreetProps;
  /** Cars the city was driving when last seen. */
  private readonly driven = new Set<number>();

  constructor(
    scene: Scene,
    city: CityLayout,
    private readonly deps: StreetLifeDeps,
    seed: string,
  ) {
    this.crowd = new CrowdModel(city, deps.settings, seed, placesIn(city));
    this.crowd.onShout = deps.onShout;
    this.art = new CrowdRenderer(scene, this.crowd, deps.settings);
    this.props = new StreetProps(scene, city, deps.realLight);
    this.props.onKnock = deps.onKnock;
  }

  /** See CrowdRenderer. */
  expect(builds: number): void {
    this.art.expect(builds);
  }

  addBody(baked: BakedPedestrian): void {
    this.art.addBody(baked);
  }

  setOfficer(baked: BakedPedestrian): void {
    this.art.setOfficer(baked);
  }

  onEvent(event: GameEvent): void {
    if (event.e === 'blast') this.crowd.alarm(event.x, event.z);
    else if (event.e === 'shot') {
      const from = this.deps.playerAt(event.shooter);
      if (!from) return;
      const { x, y, z } = from.at;
      this.crowd.bullet({ x, y: y + 1.4, z }, { x: event.endX, y: event.endY, z: event.endZ });
      this.crowd.alarm(x, z);
    } else if (event.e === 'punch' && event.target === 0) {
      const from = this.deps.playerAt(event.by);
      if (from) this.crowd.punch(from.at.x, from.at.z, from.yaw);
    }
  }

  /** `matchSeconds` is the clock the traffic lights go by. */
  update(viewer: { x: number; z: number }, dtSeconds: number, matchSeconds?: number): void {
    this.thrownOut();
    const cars = [...this.moving()];
    this.crowd.update(dtSeconds, cars, matchSeconds);
    this.props.update(viewer, dtSeconds, cars);
    this.art.update(viewer, dtSeconds, this.drivers());
  }

  /** Cars the city drove a moment ago and a player drives now: their driver is on the road. */
  private thrownOut(): void {
    for (const car of this.deps.cars()) {
      if (car.flags & VehicleFlag.Traffic) {
        this.driven.add(car.id);
        continue;
      }
      if (!this.driven.delete(car.id) || car.driver === 0) continue;
      const left = { x: -Math.cos(car.yaw), z: Math.sin(car.yaw) };
      const out = this.deps.vehicles.kinds[car.kind].width / 2 + 0.5;
      this.crowd.throwOut(car.x + left.x * out, car.z + left.z * out, left.x * 3, left.z * 3);
    }
  }

  private *moving(): Iterable<CrowdCar> {
    for (const car of this.deps.cars()) {
      if (Math.abs(car.speed) + Math.abs(car.slide) < MOVING) continue;
      const spec = this.deps.vehicles.kinds[car.kind];
      const sin = Math.sin(car.yaw);
      const cos = Math.cos(car.yaw);
      yield {
        x: car.x,
        z: car.z,
        // Ahead along the nose, and sideways while it slides (to its right).
        vx: -sin * car.speed + cos * car.slide,
        vz: -cos * car.speed - sin * car.slide,
        yaw: car.yaw,
        length: spec.length,
        width: spec.width,
      };
    }
  }

  /** Everybody to be seen through a windscreen: the city's drivers and the players who drive. */
  private *drivers(): Iterable<SeatedDriver> {
    for (const car of this.deps.cars()) {
      if (car.kind === 'motorbike' || car.flags & VehicleFlag.Wreck) continue;
      const traffic = (car.flags & VehicleFlag.Traffic) !== 0;
      if (!traffic && car.driver === 0) continue;
      const sin = Math.sin(car.yaw);
      const cos = Math.cos(car.yaw);
      yield {
        id: traffic ? car.id : car.driver,
        x: car.x - cos * SEAT_LEFT - sin * SEAT_FRONT,
        z: car.z + sin * SEAT_LEFT - cos * SEAT_FRONT,
        yaw: car.yaw,
        officer: !traffic && this.deps.isOfficer(car.driver),
      };
    }
  }
}
