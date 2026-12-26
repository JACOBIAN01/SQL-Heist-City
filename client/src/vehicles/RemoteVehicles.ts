import type { Scene } from 'three';
import {
  VehicleFlag,
  distanceToCar,
  type CarFootprint,
  type GameMap,
  type VehicleKind,
  type VehicleSettings,
  type VehicleState,
  type VehicleWire,
} from '@heist/shared';
import type { CarAssets } from './carAssets';
import { BrakeLights } from './BrakeLights';
import { inUse } from './CarLights';
import { leanOf, ROOF, rollOf, type CarModel } from './CarModel';
import type { Grip } from '../entities/RidingReach';

/** Which model draws each kind; a car's variant picks among them. */
export const MODELS_FOR: Readonly<Record<VehicleKind, readonly string[]>> = {
  sedan: ['Sedan', 'Hatchback', 'Taxi', 'Cop', 'Saloon', 'Estate', 'Family', 'Limousine'],
  sports: ['Supercar', 'Muscle', 'Coupe', 'Racer', 'Hypercar'],
  suv: ['SUV', 'LuxurySUV', 'Pickup', 'Van', 'Minivan', 'Offroader'],
  motorbike: ['Motorbike'],
};

export function modelFor(kind: VehicleKind, variant: number): string {
  const models = MODELS_FOR[kind];
  return models[variant % models.length] ?? models[0] ?? 'Sedan';
}

/** Cars further than this from the camera are not drawn (the fog has mostly hidden them). */
const DRAW_DISTANCE = 220;
const MAX_SAMPLES = 8;
/**
 * Cars far away are sent less often (every 250 ms at the slowest). A gap longer than this (ms) is a
 * car that stood still: it says nothing about how often it is sent.
 */
const SILENCE_MS = 500;
/** It stood where it was until this long (ms) before it was heard of again. */
const HOLD_BEFORE_MS = 50;
/** The motorbike's handlebar: how high, how far ahead of the middle, and from there to its ends (m). */
const HANDLEBAR = { y: 1.1, z: -0.4, half: 0.4 } as const;
/** Where a rider's feet would be (m above the road) when they sit on a motorbike. */
export const SEAT_HEIGHT = 0.28;
/** How far behind the middle of the bike its driver and who rides along sit (m). */
export const DRIVER_BACK = 0.27;
const PASSENGER_BACK = 0.65;
/** Wrists a little behind and above the bar, so that the fists close round it. */
export const ON_THE_BAR: Grip = {
  x: HANDLEBAR.half - 0.07,
  y: HANDLEBAR.y - SEAT_HEIGHT + 0.03,
  z: HANDLEBAR.z - DRIVER_BACK + 0.08,
  stoop: 0.45,
  forward: 0.28,
};
/** Either side of the driver's waist. */
export const ON_THE_DRIVER: Grip = {
  x: 0.17,
  y: 0.72,
  z: DRIVER_BACK - PASSENGER_BACK,
  stoop: 0.12,
  forward: 0.42,
};

/** Somebody on a motorbike, as drawn. */
export interface RiderPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly lean: number;
  /** What their hands are on. */
  readonly grip: Grip;
}

interface Sample {
  readonly t: number;
  readonly car: VehicleWire;
}

interface Tracked {
  latest: VehicleWire;
  readonly samples: Sample[];
  /** Smoothed gap between updates (ms), 0 until there were two. */
  interval: number;
  model: CarModel | undefined;
  /** As last drawn (the samples blended, or your prediction). */
  drawn: VehicleWire;
  readonly brakes: BrakeLights;
  braking: boolean;
  /** It was not a wreck when last seen. */
  whole: boolean;
}

/** Daytime running lights, as a share of the headlights. */
const BY_DAY = 0.06;

const lerpAngle = (a: number, b: number, t: number) =>
  a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

/**
 * Every car the server tells this client about, drawn in the past and
 * blended between snapshots like other players. The car the local player
 * drives is drawn by its prediction instead (see PredictedVehicle).
 */
export class RemoteVehicles {
  private readonly cars = new Map<number, Tracked>();
  private readonly solid = new Map<number, CarFootprint>();
  private assets: CarAssets | undefined;
  /** The ground the cars stand on: they lean with it. */
  map: GameMap | undefined;
  /** The car the local player drives (drawn by prediction, not here). */
  ownId = 0;

  constructor(
    private readonly scene: Scene,
    private readonly settings: VehicleSettings,
  ) {}

  /** Models can arrive after the first snapshots; cars seen before then get theirs now. */
  setAssets(assets: CarAssets): void {
    this.assets = assets;
    for (const tracked of this.cars.values()) this.ensureModel(tracked);
  }

  get count(): number {
    return this.cars.size;
  }

  onSnapshot(
    serverTimeMs: number,
    vehicles: readonly VehicleWire[],
    removed: readonly number[],
  ): void {
    for (const car of vehicles) {
      let tracked = this.cars.get(car.id);
      if (!tracked) {
        tracked = {
          latest: car,
          samples: [],
          interval: 0,
          model: undefined,
          drawn: car,
          brakes: new BrakeLights(),
          braking: false,
          whole: false,
        };
        this.cars.set(car.id, tracked);
        this.ensureModel(tracked);
      }
      tracked.latest = car;
      this.solid.set(car.id, { state: car, spec: this.settings.kinds[car.kind] });
      record(tracked, serverTimeMs, car);
    }
    for (const id of removed) {
      const tracked = this.cars.get(id);
      if (tracked?.model) this.scene.remove(tracked.model.object);
      this.cars.delete(id);
      this.solid.delete(id);
    }
  }

  /** The newest state the server sent for a car (what a driver's prediction rewinds to). */
  latest(id: number): VehicleWire | undefined {
    return this.cars.get(id)?.latest;
  }

  /** Which paint a driver's car wears (their cosmetic); undefined for none. */
  paintOf: ((driver: number) => number | undefined) | undefined;

  /** Whether the left one of a flashing police car's two lamps is lit now, or the right one. */
  leftLit: (id: number) => boolean = () => true;

  /** Every car there is a drawing of. */
  *models(): IterableIterator<readonly [number, CarModel]> {
    for (const [id, { model }] of this.cars) if (model) yield [id, model];
  }

  modelOf(id: number): CarModel | undefined {
    return this.cars.get(id)?.model;
  }

  /**
   * Every car as the server last placed it, for the local player to bump into.
   * The newest state, not the drawn (past) one: the server collides against
   * where cars are now, and prediction should agree with it.
   */
  footprints(): Iterable<CarFootprint> {
    // A live view: each walk sees the cars as they are then.
    return { [Symbol.iterator]: () => this.solid.values() };
  }

  /** Every car's newest state from the server. */
  *states(): IterableIterator<VehicleWire> {
    for (const { latest } of this.cars.values()) yield latest;
  }

  /** Every car as it is drawn right now (what effects and eyes go by). */
  *drawn(): IterableIterator<VehicleWire> {
    for (const tracked of this.cars.values()) yield tracked.drawn;
  }

  drawnState(id: number): VehicleWire | undefined {
    return this.cars.get(id)?.drawn;
  }

  /** Where your prediction drew the car you drive. */
  placeOwn(state: VehicleState): void {
    const tracked = this.cars.get(this.ownId);
    if (tracked) tracked.drawn = { ...tracked.latest, ...state };
  }

  /** Everybody in a car: their bodies are hidden inside it (but see {@link riders}). */
  drivers(out: Set<number>): Set<number> {
    out.clear();
    for (const { latest } of this.cars.values()) {
      if (latest.driver) out.add(latest.driver);
      for (const id of latest.passengers ?? []) if (id) out.add(id);
    }
    return out;
  }

  /** People on a motorbike are in plain sight: where each one sits. */
  riders(out: Map<number, RiderPose>): Map<number, RiderPose> {
    out.clear();
    for (const { drawn } of this.cars.values()) {
      if (drawn.kind !== 'motorbike') continue;
      const lean = rollOf(drawn, this.settings.kinds.motorbike);
      const seat = (id: number, behind: number, grip: Grip) =>
        out.set(id, {
          x: drawn.x + Math.sin(drawn.yaw) * behind,
          y: drawn.y + SEAT_HEIGHT,
          z: drawn.z + Math.cos(drawn.yaw) * behind,
          yaw: drawn.yaw,
          lean,
          grip,
        });
      if (drawn.driver) seat(drawn.driver, DRIVER_BACK, ON_THE_BAR);
      for (const id of drawn.passengers ?? []) if (id) seat(id, PASSENGER_BACK, ON_THE_DRIVER);
    }
    return out;
  }

  /**
   * The nearest car within reach of (x, z) that F does something with: an empty one or the city's
   * own to take, a squad-mate's to ride in, a stranger's slow enough to pull them out of.
   */
  carNear(
    x: number,
    z: number,
    isMate: (id: number) => boolean = () => false,
  ): { readonly car: VehicleWire; readonly how: 'in' | 'along' | 'steal' } | undefined {
    let best: ReturnType<RemoteVehicles['carNear']>;
    let bestDistance = this.settings.enterRange;
    for (const { latest: car } of this.cars.values()) {
      if (car.flags & VehicleFlag.Wreck) continue;
      const spec = this.settings.kinds[car.kind];
      const d = distanceToCar(car, spec, x, z);
      if (d > bestDistance) continue;
      const how = !car.driver
        ? car.flags & VehicleFlag.Traffic
          ? 'steal'
          : 'in'
        : isMate(car.driver)
          ? 'along'
          : 'steal';
      if (how === 'along') {
        const taken = (car.passengers ?? []).filter((id) => id !== 0).length;
        if (taken >= spec.seats - 1) continue;
      } else if (how === 'steal' && car.driver && Math.abs(car.speed) > this.settings.jackMaxSpeed)
        continue;
      best = { car, how };
      bestDistance = d;
    }
    return best;
  }

  /**
   * Draws every car `delayMs` in the past, blended between the two samples around that time; one
   * the server sends less often 1.5 of its gaps in the past, so there are two to blend between.
   */
  update(serverTimeMs: number, delayMs: number, viewer: { x: number; z: number }): void {
    for (const [id, tracked] of this.cars) {
      const model = tracked.model;
      if (!model) continue;
      model.setPaint(tracked.latest.driver ? this.paintOf?.(tracked.latest.driver) : undefined);
      if (id === this.ownId) continue; // drawn by prediction
      const at = serverTimeMs - Math.max(delayMs, tracked.interval * 1.5);
      const pose = sample(tracked.samples, at) ?? tracked.latest;
      model.object.visible = Math.hypot(pose.x - viewer.x, pose.z - viewer.z) < DRAW_DISTANCE;
      const moved =
        Math.hypot(pose.x - tracked.drawn.x, pose.z - tracked.drawn.z) * Math.sign(pose.speed);
      tracked.drawn = pose;
      const alive = pose.speed !== 0 || pose.slide !== 0 || pose.driver !== 0;
      const spec = this.settings.kinds[pose.kind];
      model.pose(pose, moved, alive, rollOf(pose, spec), leanOf(pose, spec, this.map));
    }
  }

  /**
   * Shows the state every car is in: lamps, dents, who sits in it, how much of it is worth drawing.
   * Once a frame, after the cars were placed. `dark`: 0 by day … 1 at night.
   */
  dress(dark: number, viewer: { x: number; y: number; z: number }, dtSeconds: number): void {
    for (const tracked of this.cars.values()) {
      const { model, drawn: car } = tracked;
      tracked.braking = tracked.brakes.update(car, dtSeconds) && inUse(car);
      if (!model?.object.visible) continue;
      model.seenFrom(Math.hypot(car.x - viewer.x, car.y - viewer.y, car.z - viewer.z));
      const used = inUse(car);
      const burnt = (car.flags & VehicleFlag.Wreck) !== 0;
      if (burnt && tracked.whole) this.onWreck?.(car, model);
      tracked.whole = !burnt;
      model.setState({
        lamps: used ? Math.max(BY_DAY, dark) : 0,
        brakes: tracked.braking ? 1 : 0,
        damage: Math.min(1, Math.max(0, 1 - car.hp / 100)),
        burnt,
        people: used ? 1 + Math.sign(car.passengers?.find((id) => id !== 0) ?? 0) : 0,
        // A police car's lamps take turns; a taxi's sign is lit when it is for hire.
        roof:
          car.flags & VehicleFlag.Siren ? (this.leftLit(car.id) ? ROOF.left : ROOF.right) : dark,
      });
    }
  }

  braking(id: number): boolean {
    return this.cars.get(id)?.braking ?? false;
  }

  /** Hears of every car that blows up while you can see it. */
  onWreck: ((car: VehicleWire, model: CarModel) => void) | undefined;

  private ensureModel(tracked: Tracked): void {
    if (tracked.model || !this.assets) return;
    tracked.model = this.assets.create(
      modelFor(tracked.latest.kind, tracked.latest.variant),
      tracked.latest.id,
    );
    tracked.model.pose(tracked.latest, 0, false);
    this.scene.add(tracked.model.object);
  }
}

/** Keeps a new state of a car, and how often they come. */
function record(tracked: Tracked, t: number, car: VehicleWire): void {
  const { samples } = tracked;
  const last = samples[samples.length - 1];
  if (last) {
    const gap = t - last.t;
    if (gap > SILENCE_MS) samples.push({ t: t - HOLD_BEFORE_MS, car: last.car });
    else tracked.interval += (gap - tracked.interval) * (tracked.interval === 0 ? 1 : 0.3);
  }
  samples.push({ t, car });
  while (samples.length > MAX_SAMPLES) samples.shift();
}

/** The car's state at time `t`, blended between the samples either side (or the nearest end). */
function sample(samples: readonly Sample[], t: number): VehicleWire | undefined {
  if (samples.length === 0) return undefined;
  const first = samples[0] as Sample;
  if (t <= first.t) return first.car;
  for (let i = 1; i < samples.length; i++) {
    const b = samples[i] as Sample;
    if (b.t < t) continue;
    const a = samples[i - 1] as Sample;
    const k = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
    return {
      ...b.car,
      x: a.car.x + (b.car.x - a.car.x) * k,
      y: a.car.y + (b.car.y - a.car.y) * k,
      vy: a.car.vy + (b.car.vy - a.car.vy) * k,
      z: a.car.z + (b.car.z - a.car.z) * k,
      yaw: lerpAngle(a.car.yaw, b.car.yaw, k),
      steer: a.car.steer + (b.car.steer - a.car.steer) * k,
      speed: a.car.speed + (b.car.speed - a.car.speed) * k,
      slide: a.car.slide + (b.car.slide - a.car.slide) * k,
    };
  }
  return (samples[samples.length - 1] as Sample).car;
}
