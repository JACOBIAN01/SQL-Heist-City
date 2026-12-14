import {
  raycastMap,
  roadLines,
  type HeistSettings,
  type Rng,
  type SpawnPoint,
} from '@heist/shared';
import type { Player } from '../../game/Player';
import type { MatchApi } from '../MatchApi';
import { EYE, newNpcState } from '../NpcDriver';
import { distance, type Officer, type Patrol, type Point } from './OfficerOrders';
import { PatrolDriver } from './PatrolDriver';

type Settings = HeistSettings['police'];

/** The officers and cars after one player. */
export interface Force {
  /** How wanted the player is: the hotter, the heavier the gear. */
  readonly stars: number;
  readonly officers: Officer[];
  readonly patrols: Patrol[];
}

/** Patrol cars nobody needs are taken away once no player is this close (m). */
const CLEAR_AWAY = 70;
/** The police car among the cars of the model file. */
const POLICE_CAR = { kind: 'sedan', variant: 3 } as const;

/** Puts officers and their cars on the street, and takes them away again. */
export class Dispatch {
  /** Cars left standing: their officers are gone, or no longer needed. */
  private readonly leftCars = new Set<number>();

  constructor(
    private readonly match: MatchApi,
    private readonly rng: Rng,
  ) {}

  adopt(carId: number): void {
    this.leftCars.add(carId);
  }

  /** A patrol car with officers in it, out of sight and on the road. */
  sendPatrol(force: Force, from: Point, s: Settings, officers: number): void {
    const spot = this.spawnSpot(from, s);
    if (!spot) return;
    const city = this.match.map.city;
    const { garage } = this.match;
    for (const car of garage.all()) if (distance(car.state, spot) < 7) return; // taken just now: another place next tick
    if (!city) {
      for (let i = 0; i < officers; i++) this.spawn(force, s, spot, undefined);
      return;
    }
    // Along the street it stands on, toward the middle of the city.
    const roads = roadLines(city);
    const near = (lines: readonly number[], v: number) =>
      Math.min(...lines.map((l) => Math.abs(l - v)));
    const vertical = near(roads.x, spot.x) <= near(roads.z, spot.z);
    const yaw = vertical ? (spot.z > 0 ? 0 : Math.PI) : spot.x > 0 ? Math.PI / 2 : -Math.PI / 2;
    const car = garage.addPatrol({ x: spot.x, z: spot.z, yaw, ...POLICE_CAR });
    force.patrols.push({ car, driver: new PatrolDriver(this.match) });
    for (let i = 0; i < officers; i++) garage.board(this.spawn(force, s, spot, undefined), car);
  }

  /** Where officers appear: street spawns out of the target's sight and at the asked distance. */
  private spawnSpot(target: Point, s: Settings): SpawnPoint | undefined {
    const spawns = this.match.map.patrolSpots ?? this.match.map.spawns;
    const order = this.rng.shuffle(spawns);
    const body = target;
    let fallback: SpawnPoint | undefined;
    for (const spot of order) {
      const d = Math.hypot(spot.x - body.x, spot.z - body.z);
      if (d < s.spawnMin || d > s.spawnMax) continue;
      const len = d || 1;
      const wall = raycastMap(
        this.match.map,
        body.x,
        EYE,
        body.z,
        (spot.x - body.x) / len,
        0,
        (spot.z - body.z) / len,
        d,
      );
      if (wall !== undefined && wall < d - 0.5) return spot; // out of sight: best
      fallback ??= spot;
    }
    return fallback;
  }

  spawn(force: Force, s: Settings, spot: SpawnPoint, post: Point | undefined): Player {
    const player = this.match.addGuard(
      'Police',
      spot,
      0,
      s.weapon,
      force.stars >= s.swatFromStars ? 'swat' : 'police',
    );
    player.isPolice = true;
    force.officers.push({ player, post, npc: newNpcState(spot), detour: undefined });
    return player;
  }

  drop(force: Force, officer: Officer): void {
    const i = force.officers.indexOf(officer);
    if (i >= 0) force.officers.splice(i, 1);
    this.match.removeNpc(officer.player);
  }

  /** Patrol cars without officers stay where they are (and can be taken) until nobody is near. */
  clearCars(forces: Iterable<Force>): void {
    if (this.match.tick % this.match.tickRate !== 0) return;
    const { garage } = this.match;
    for (const force of forces)
      for (let i = force.patrols.length - 1; i >= 0; i--) {
        const { car } = force.patrols[i] as Patrol;
        if (force.officers.some((o) => o.player.vehicleId === car.id)) continue;
        force.patrols.splice(i, 1);
        this.leftCars.add(car.id);
      }
    for (const id of this.leftCars) {
      const car = garage.get(id);
      if (car && car.driver === 0) car.siren = false;
      const needed =
        car &&
        (car.driver !== 0 ||
          [...this.match.playerList()].some(
            (p) => !p.isDummy && distance(p.body, car.state) < CLEAR_AWAY,
          ));
      if (needed) continue;
      this.leftCars.delete(id);
      garage.remove(id);
    }
  }

  /** Nobody is after the player any more. The cars stay where they are for now. */
  dismiss(force: Force): void {
    for (const o of force.officers.splice(0)) this.match.removeNpc(o.player);
    for (const p of force.patrols.splice(0)) this.leftCars.add(p.car.id);
  }

  /** Every car gone at once (a new round). */
  reset(): void {
    for (const id of this.leftCars) this.match.garage.remove(id);
    this.leftCars.clear();
  }
}
