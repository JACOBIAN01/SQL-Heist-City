import {
  BODY_ABOVE_CARS,
  colliderGridFor,
  controlsOf,
  createBody,
  distanceToCar,
  exitSpots,
  groundAt,
  rayCar,
  raycastMap,
  type Aabb,
  type GameEvent,
  type GameMap,
  type InputCommand,
  type MovementSettings,
  type Vec3,
  type VehicleMessage,
  type VehicleReply,
  type VehicleSettings,
} from '@heist/shared';
import type { Player } from './Player';
import { RunOverRule } from './RunOverRule';
import type { Vehicle, VehicleFleet } from './VehicleFleet';

/** Share of a car's speed passed on to somebody it hits. */
const RUN_OVER_PUSH = 0.7;
/** Share of the car's speed somebody jumping (or thrown) out keeps. */
const BAIL_KEEP = 0.8;
/** A blast is aimed at about chest height when checking for walls in between. */
const CHEST = 1;
/** Anybody still in a car that blows up takes this much: nobody sits through it. */
const INSIDE_BLAST = 400;

/**
 * What cars need from the match. A narrow interface (SOLID: I — Why: cars can hurt, throw and
 * tell people things, but cannot reach into shooting, snapshots or the heist).
 */
export interface CarHost {
  readonly players: ReadonlyMap<number, Player>;
  readonly tick: number;
  readonly tickRate: number;
  readonly map: GameMap;
  readonly movement: MovementSettings;
  damage(victim: Player, amount: number, attacker: Player): void;
  /** Throws somebody off their feet. */
  knock(victim: Player, vx: number, vy: number, vz: number): void;
  /** Their past positions no longer mean anything (they were put somewhere else). */
  forgetPast(player: Player): void;
  tell(event: GameEvent): void;
  /** A player took a car that somebody was using. */
  stolen(thief: Player): void;
}

/**
 * Everything people and cars do to each other: getting in (or pulling the driver out), getting out
 * (or jumping), sitting in the other seats, being run over, and cars that are shot, crashed, burn
 * and blow up. How a car moves is VehicleFleet's and the shared physics'.
 */
export class CarSystem {
  private readonly runOver: RunOverRule;
  private readonly nearBoxes: Aabb[] = [];

  constructor(
    private readonly host: CarHost,
    readonly fleet: VehicleFleet,
    private settings: VehicleSettings,
  ) {
    this.runOver = new RunOverRule(
      settings.runOver,
      host.tickRate,
      host.movement.radius,
      BODY_ABOVE_CARS,
    );
  }

  configure(settings: VehicleSettings): void {
    this.settings = settings;
    this.fleet.apply(settings);
    this.runOver.configure(settings.runOver);
  }

  carOf(player: Player): Vehicle | undefined {
    return player.vehicleId ? this.fleet.get(player.vehicleId) : undefined;
  }

  // --- getting in and out ---------------------------------------------------

  request(player: Player, message: VehicleMessage): VehicleReply {
    const reason =
      message.action === 'enter' ? this.enter(player, message.vehicle) : this.leave(player);
    return {
      t: 'vehicle_result',
      ref: message.ref,
      ok: reason === undefined,
      ...(reason ? { reason } : {}),
    };
  }

  /**
   * Takes a seat: the wheel of an empty or traffic car, a seat beside a squad-mate, or the wheel
   * of somebody else's car by pulling them out of it.
   */
  private enter(player: Player, id: number): VehicleReply['reason'] {
    if (!player.alive || player.body.down > 0) return 'dead';
    if (player.vehicleId !== 0) return 'already_driving';
    const car = this.fleet.get(id);
    if (!car || car.wrecked) return 'unknown_vehicle';
    const { x, z } = player.body;
    if (distanceToCar(car.state, car.spec, x, z) > this.settings.enterRange) return 'too_far';
    const driver = car.driver ? this.host.players.get(car.driver) : undefined;
    if (driver && player.squad !== 0 && player.squad === driver.squad) {
      const seat = car.freeSeat();
      if (seat === undefined) return 'taken';
      car.passengers[seat] = player.id;
    } else {
      const inUse = car.ai || car.patrol || driver !== undefined;
      if (driver) {
        if (Math.abs(car.state.speed) > this.settings.jackMaxSpeed) return 'too_fast';
        this.throwOut(driver, car, 0);
      }
      car.driver = player.id;
      if (inUse) this.host.stolen(player);
    }
    player.vehicleId = car.id;
    this.ride(player, car);
    return undefined;
  }

  /** Puts somebody in a car without the asking (officers in their patrol car); false when it is full. */
  board(player: Player, car: Vehicle): boolean {
    if (car.driver === 0) car.driver = player.id;
    else {
      const seat = car.freeSeat();
      if (seat === undefined) return false;
      car.passengers[seat] = player.id;
    }
    player.vehicleId = car.id;
    this.ride(player, car);
    return true;
  }

  /** Out of the car now, however fast it goes and wherever there is room. */
  stepOut(player: Player): void {
    const car = this.carOf(player);
    if (!car) return;
    const spot = this.exitOf(car);
    this.release(player);
    if (spot) this.place(player, spot);
  }

  private leave(player: Player): VehicleReply['reason'] {
    const car = this.carOf(player);
    if (!car) return 'not_driving';
    const speed = Math.hypot(car.state.speed, car.state.slide);
    if (speed > this.settings.exitMaxSpeed) {
      this.throwOut(player, car, (speed - this.settings.exitMaxSpeed) * this.settings.bailDamage);
      return undefined;
    }
    const spot = this.exitOf(car);
    if (!spot) return 'no_room';
    this.release(player);
    this.place(player, spot);
    return undefined;
  }

  /** Out onto the road and off their feet: jumped, pulled out, or thrown by a crash. */
  private throwOut(player: Player, car: Vehicle, damage: number): void {
    const { yaw, speed, slide } = car.state;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    this.release(player);
    this.place(player, this.exitOf(car) ?? { x: car.state.x, z: car.state.z }, car.state.y);
    this.host.knock(
      player,
      (-sin * speed + cos * slide) * BAIL_KEEP,
      2.5,
      (-cos * speed - sin * slide) * BAIL_KEEP,
    );
    if (damage > 0) this.host.damage(player, damage, this.blameFor(car, player));
  }

  private place(player: Player, at: { readonly x: number; readonly z: number }, from = 0): void {
    // From a car in the air you start where it was and fall.
    const y = Math.max(groundAt(this.host.map, at.x, at.z), from);
    Object.assign(player.body, createBody(at.x, y, at.z));
    this.host.forgetPast(player);
  }

  private exitOf(car: Vehicle): { x: number; z: number } | undefined {
    return exitSpots(car.state, car.spec).find((p) => this.standable(p.x, p.z, car));
  }

  /** Frees a player's seat where they are (death, leaving): the car rolls on. */
  release(player: Player): void {
    this.carOf(player)?.vacate(player.id);
    player.vehicleId = 0;
  }

  /** Whether a standing body fits at (x, z): no wall, no building, no other car. */
  private standable(x: number, z: number, except: Vehicle): boolean {
    const { movement, map } = this.host;
    const r = movement.radius;
    const n = colliderGridFor(map).query(x - r, z - r, x + r, z + r, this.nearBoxes);
    for (let i = 0; i < n; i++) {
      const b = this.nearBoxes[i] as Aabb;
      const overlaps = x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ;
      if (overlaps && b.maxY > movement.stepHeight && b.minY < movement.standHeight) return false;
    }
    if (Math.abs(x) > map.halfSize || Math.abs(z) > map.halfSize) return false;
    for (const car of this.fleet.all())
      if (car !== except && distanceToCar(car.state, car.spec, x, z) < r) return false;
    return true;
  }

  // --- driving --------------------------------------------------------------

  /** One command of somebody in a car: the driver's moves it, everyone's body rides along. */
  drive(player: Player, car: Vehicle, command: InputCommand): void {
    if (car.driver === player.id)
      this.crashed(car, this.fleet.drive(car, controlsOf(command), this.host.map));
    this.ride(player, car);
  }

  /** The body sits where the car is (shots can still find them through the window). */
  private ride(player: Player, car: Vehicle): void {
    if (player.vehicleId !== car.id) return; // thrown out just now
    const b = player.body;
    b.x = car.state.x;
    b.z = car.state.z;
    b.y = car.state.y;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    b.onGround = true;
    b.crouching = false;
    b.down = 0;
  }

  /** Once a tick, after everybody's input: empty cars roll, fires burn, people get hit. */
  step(): void {
    const { host, fleet } = this;
    for (const car of fleet.all()) this.burn(car);
    fleet.coast(host.map, 1 / host.tickRate);
    fleet.settle();
    for (const player of host.players.values()) {
      const car = this.carOf(player);
      if (car) this.ride(player, car);
    }
    this.runOverPass();
  }

  /** Cars with a driver hurt people on foot they touch; the kill is the driver's (12.3). */
  private runOverPass(): void {
    const { host } = this;
    for (const car of this.fleet.all()) {
      const driver = car.driver ? host.players.get(car.driver) : undefined;
      if (!driver || car.state.speed === 0) continue;
      for (const person of host.players.values()) {
        if (person === driver || !person.alive || person.vehicleId !== 0) continue;
        const { x, z, y } = person.body;
        const damage = this.runOver.hit(host.tick, car, { id: person.id, x, z, y });
        if (damage <= 0) continue;
        host.damage(person, damage, driver);
        // Thrown the way the car was going, and up over the bonnet.
        const { yaw, speed } = car.state;
        const push = speed * RUN_OVER_PUSH;
        host.knock(person, -Math.sin(yaw) * push, 4, -Math.cos(yaw) * push);
      }
    }
  }

  // --- damage ---------------------------------------------------------------

  /** The car lost `impact` m/s against something. */
  private crashed(car: Vehicle, impact: number): void {
    const { damage } = this.settings;
    if (impact > damage.safeImpact)
      this.hurt(car, (impact - damage.safeImpact) * damage.perImpact, undefined);
    if (car.spec.throwsRiderAt > 0 && impact >= car.spec.throwsRiderAt)
      for (const id of car.occupants()) {
        const rider = this.host.players.get(id);
        if (rider) this.throwOut(rider, car, impact * this.settings.bailDamage);
      }
  }

  /** The car a bullet meets first along a ray, within `range`; `skip` is the shooter's own. */
  firstHit(
    from: Vec3,
    dir: Vec3,
    range: number,
    skip: number,
  ): { readonly car: Vehicle; readonly distance: number } | undefined {
    let best: Vehicle | undefined;
    let distance = range;
    for (const car of this.fleet.all()) {
      if (car.id === skip) continue;
      const d = rayCar(from.x, from.y, from.z, dir.x, dir.y, dir.z, car, distance);
      if (d !== undefined && d < distance) [best, distance] = [car, d];
    }
    return best ? { car: best, distance } : undefined;
  }

  shot(car: Vehicle, damage: number, shooter: Player): void {
    this.hurt(car, damage * this.settings.damage.bulletShare, shooter);
  }

  /** Takes health off a car; at none left it catches fire. */
  hurt(car: Vehicle, amount: number, by: Player | undefined): void {
    if (car.wrecked || amount <= 0) return;
    if (by) car.hurtBy = by.id;
    if (car.health <= 0) return;
    car.health = Math.max(0, car.health - amount);
    if (car.health > 0) return;
    car.burnsUntil =
      this.host.tick + Math.ceil(this.settings.damage.burnSeconds * this.host.tickRate);
  }

  private burn(car: Vehicle): void {
    const { tick, tickRate, players } = this.host;
    if (car.burnsUntil !== 0 && tick >= car.burnsUntil) this.explode(car);
    if (!car.wrecked || tick < car.wreckUntil) return;
    // A fresh one, where nobody is close enough to see it appear.
    const { x, z } = car.home;
    for (const p of players.values())
      if (!p.isDummy && Math.hypot(p.body.x - x, p.body.z - z) < 40) {
        car.wreckUntil = tick + tickRate;
        return;
      }
    car.renew();
  }

  private explode(car: Vehicle): void {
    const { host } = this;
    const { damage } = this.settings;
    const at = { x: car.state.x, y: car.state.y + 0.5, z: car.state.z };
    const inside = [...car.occupants()];
    car.wreck(host.tick + Math.ceil(damage.wreckSeconds * host.tickRate));
    host.tell({ e: 'blast', ...at });
    for (const id of inside) {
      const player = host.players.get(id);
      if (!player) continue;
      this.release(player);
      host.damage(player, INSIDE_BLAST, this.blameFor(car, player));
    }
    for (const player of host.players.values()) {
      if (!player.alive || inside.includes(player.id)) continue;
      const dx = player.body.x - at.x;
      const dy = player.body.y - at.y;
      const dz = player.body.z - at.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > damage.blastRadius || this.walled(at, dx, dy, dz, d)) continue;
      const share = 1 - d / damage.blastRadius;
      const flat = Math.hypot(dx, dz) || 1;
      const push = damage.blastThrow * share;
      if (player.vehicleId === 0)
        host.knock(player, (dx / flat) * push, 3 + 4 * share, (dz / flat) * push);
      host.damage(player, damage.blastDamage * share, this.blameFor(car, player));
    }
    // The cars next to it: enough to set a damaged one off as well.
    const by = host.players.get(car.hurtBy);
    for (const other of this.fleet.all()) {
      const d = Math.hypot(other.state.x - at.x, other.state.z - at.z);
      if (other !== car && d < damage.blastRadius)
        this.hurt(other, damage.blastDamage * (1 - d / damage.blastRadius), by);
    }
  }

  /** Whether something solid stands between an explosion and somebody's chest. */
  private walled(at: Vec3, dx: number, dy: number, dz: number, d: number): boolean {
    if (d < 1) return false;
    const up = dy + CHEST;
    const len = Math.hypot(dx, up, dz);
    return (
      raycastMap(this.host.map, at.x, at.y, at.z, dx / len, up / len, dz / len, len) !== undefined
    );
  }

  /** Whose doing it was: the last to damage the car, else the victim's own. */
  private blameFor(car: Vehicle, victim: Player): Player {
    return this.host.players.get(car.hurtBy) ?? victim;
  }
}
