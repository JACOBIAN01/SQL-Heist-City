import {
  collideCars,
  createVehicle,
  onFlatTyres,
  quantiseVehicleState,
  SIM_DT,
  stepVehicle,
  VehicleFlag,
  type DriveControls,
  type GameMap,
  type ParkedCar,
  type VehicleKind,
  type VehicleSettings,
  type VehicleSpec,
  type VehicleState,
  type VehicleWire,
} from '@heist/shared';

/** Other cars further than this (m, centre to centre) cannot touch the one moving. */
const CONTACT_RANGE = 6;
const STILL: DriveControls = { throttle: 0, steer: 0, handbrake: false };

/** One car in the match: where it stands now, who drives it, and where it parks between rounds. */
export class Vehicle {
  state: VehicleState;
  /** Player id at the wheel, 0 when empty. */
  driver = 0;
  /** Player ids in the other seats, 0 for a free one. */
  readonly passengers = [0, 0, 0];
  /** Hit points left (41.4). */
  health: number;
  /** Tick at which it blows up, 0 while it is not on fire. */
  burnsUntil = 0;
  /** A burnt-out wreck until this tick, 0 otherwise. */
  wreckUntil = 0;
  /** The last player to damage it: an explosion is their doing. */
  hurtBy = 0;
  /** Lights and siren (a police car on its way). */
  siren = false;
  /** Drove over spikes; as it stays until it is renewed (44.5). */
  flat = false;
  /** A police car sent after somebody: it goes back to the station, not to a parking spot. */
  patrol = false;
  /** A car that belongs to the traffic (Phase 29.2); a player taking the wheel makes it an ordinary car. */
  readonly traffic: boolean = false;
  /** Driven by the traffic system right now. */
  ai = false;

  constructor(
    readonly id: number,
    readonly kind: VehicleKind,
    readonly variant: number,
    public spec: VehicleSpec,
    readonly home: ParkedCar,
    traffic = false,
  ) {
    this.traffic = traffic;
    this.ai = traffic;
    this.state = createVehicle(home.x, home.z, home.yaw);
    this.health = spec.hp;
  }

  /** How it handles in the state it is in. */
  get handling(): VehicleSpec {
    return this.flat ? onFlatTyres(this.spec) : this.spec;
  }

  get moving(): boolean {
    return this.state.speed !== 0 || this.state.slide !== 0 || this.state.vy !== 0;
  }

  get wrecked(): boolean {
    return this.wreckUntil !== 0;
  }

  /** The next free seat beside the driver, if the car has one. */
  freeSeat(): number | undefined {
    const seat = this.passengers.slice(0, this.spec.seats - 1).indexOf(0);
    return seat < 0 ? undefined : seat;
  }

  /** Everybody in it, the driver first. */
  *occupants(): IterableIterator<number> {
    if (this.driver) yield this.driver;
    for (const id of [...this.passengers]) if (id) yield id;
  }

  vacate(playerId: number): void {
    if (this.driver === playerId) this.driver = 0;
    const seat = this.passengers.indexOf(playerId);
    if (seat >= 0) this.passengers[seat] = 0;
  }

  /** Burnt out, until `tick`. */
  wreck(tick: number): void {
    this.burnsUntil = 0;
    this.health = 0;
    this.wreckUntil = tick;
    this.ai = false;
    this.siren = false;
    this.state.speed = 0;
    this.state.slide = 0;
  }

  /** As new, at its parking spot. */
  renew(): void {
    this.state = createVehicle(this.home.x, this.home.z, this.home.yaw);
    this.driver = 0;
    this.passengers.fill(0);
    this.health = this.spec.hp;
    this.burnsUntil = 0;
    this.wreckUntil = 0;
    this.hurtBy = 0;
    this.siren = false;
    this.flat = false;
    this.ai = this.traffic;
  }

  /** The car as a client sees it. */
  wire(): VehicleWire {
    return this.wireInto({} as VehicleWire);
  }

  /** The same, written into an existing object (snapshots reuse theirs every tick). */
  wireInto(target: VehicleWire): VehicleWire {
    const out = target as { -readonly [K in keyof VehicleWire]: VehicleWire[K] };
    const s = this.state;
    out.id = this.id;
    out.kind = this.kind;
    out.variant = this.variant;
    out.x = s.x;
    out.y = s.y;
    out.z = s.z;
    out.vy = s.vy;
    out.yaw = s.yaw;
    out.steer = s.steer;
    out.speed = s.speed;
    out.driver = this.driver;
    out.slide = s.slide;
    out.hp = Math.ceil((this.health / this.spec.hp) * 100);
    out.flags =
      (this.ai ? VehicleFlag.Traffic : 0) |
      (this.siren ? VehicleFlag.Siren : 0) |
      (this.burnsUntil !== 0 ? VehicleFlag.Burning : 0) |
      (this.wrecked ? VehicleFlag.Wreck : 0) |
      (this.flat ? VehicleFlag.Flat : 0);
    out.passengers = this.passengers;
    return out;
  }
}

/**
 * Every car in a match. The server owns them: a driver's input steers their
 * car through the same shared physics the client predicts with; empty cars
 * roll to a stop; cars shove each other. States are quantised after each
 * tick to exactly what the wire carries, so a driver's replay starts from
 * the same numbers the server has.
 */
export class VehicleFleet {
  private readonly cars = new Map<number, Vehicle>();
  private nextId = 1;
  /** Cars the city drove this tick. */
  private readonly driven = new Set<Vehicle>();

  constructor(
    map: GameMap,
    private settings: VehicleSettings,
  ) {
    (map.parkedCars ?? []).forEach((home) => {
      const id = this.nextId++;
      this.cars.set(id, new Vehicle(id, home.kind, home.variant, settings.kinds[home.kind], home));
    });
  }

  get size(): number {
    return this.cars.size;
  }

  /** Adds a car that drives itself along the streets; it replicates like any other car. */
  addTraffic(home: ParkedCar): Vehicle {
    return this.add(home, true);
  }

  /** A police car on its way to somebody (44.1). */
  addPatrol(home: ParkedCar): Vehicle {
    const car = this.add(home, false);
    car.patrol = true;
    car.siren = true;
    return car;
  }

  /** Ids are never used twice, so no client mistakes a new car for one it remembers. */
  private add(home: ParkedCar, traffic: boolean): Vehicle {
    const id = this.nextId++;
    const car = new Vehicle(
      id,
      home.kind,
      home.variant,
      this.settings.kinds[home.kind],
      home,
      traffic,
    );
    this.cars.set(id, car);
    return car;
  }

  remove(id: number): void {
    this.cars.delete(id);
  }

  get(id: number): Vehicle | undefined {
    return this.cars.get(id);
  }

  all(): IterableIterator<Vehicle> {
    return this.cars.values();
  }

  /** New car numbers (admin edit); cars keep their place, so call it between rounds. */
  apply(settings: VehicleSettings): void {
    this.settings = settings;
    for (const car of this.cars.values()) car.spec = settings.kinds[car.kind];
  }

  get enterRange(): number {
    return this.settings.enterRange;
  }

  get exitMaxSpeed(): number {
    return this.settings.exitMaxSpeed;
  }

  /** One fixed step of a driver's input; returns the speed (m/s) lost to whatever it hit. */
  drive(car: Vehicle, controls: DriveControls, map: GameMap): number {
    const lost = stepVehicle(car.state, controls, SIM_DT, map, car.handling);
    return Math.max(lost, this.shove(car));
  }

  /** A whole server tick of a car nobody sits in but the city drives; it does not coast as well. */
  driveTick(car: Vehicle, controls: DriveControls, map: GameMap, tickSeconds: number): void {
    const steps = Math.max(1, Math.round(tickSeconds / SIM_DT));
    for (let i = 0; i < steps; i++) this.drive(car, controls, map);
    this.driven.add(car);
  }

  /**
   * Empty cars that are still rolling (a driver jumped out, or another car hit
   * them) coast for one server tick, in the same fixed steps a driver uses.
   */
  coast(map: GameMap, tickSeconds: number): void {
    const steps = Math.max(1, Math.round(tickSeconds / SIM_DT));
    for (const car of this.cars.values()) {
      if (car.driver !== 0 || !car.moving || this.driven.has(car)) continue;
      for (let i = 0; i < steps && car.moving; i++) {
        stepVehicle(car.state, STILL, SIM_DT, map, car.handling);
        this.shove(car);
      }
    }
    this.driven.clear();
  }

  /** Snaps every car to wire precision: what clients are told is exactly what is simulated. */
  settle(): void {
    for (const car of this.cars.values()) quantiseVehicleState(car.state);
  }

  /** Every car back to its parking spot, empty (a new round). Drivers must be let out first. */
  reset(): void {
    for (const car of this.cars.values()) car.renew();
  }

  /** Pushes a moving car out of any car it drove into (the other gets some of the shove); returns the speed lost. */
  private shove(car: Vehicle): number {
    const before = car.state.speed;
    let lost = 0;
    for (const other of this.cars.values()) {
      if (other === car) continue;
      if (Math.abs(other.state.x - car.state.x) > CONTACT_RANGE) continue;
      if (Math.abs(other.state.z - car.state.z) > CONTACT_RANGE) continue;
      if (collideCars(car.state, car.spec, other.state, other.spec))
        lost = Math.max(lost, Math.abs(before - car.state.speed));
    }
    return lost;
  }
}
