import type { CrewMessage, HeistSettings, SquadRole } from '@heist/shared';
import type { Player } from '../game/Player';
import type { HeistEvents } from './HeistEvents';
import type { MatchApi } from './MatchApi';

type Settings = HeistSettings['crew'];
type Stage = CrewMessage['stage'];

/** One squad's heist: which bank, and how far they are. */
interface Job {
  readonly bank: string;
  readonly door: { readonly x: number; readonly z: number };
  stage: Stage;
  /** What each member was last told, so only changes are sent. */
  told: string;
  /** Tick of the last sign of life. */
  since: number;
}

/** A job nobody works on any more is forgotten after this long (s). */
const STALE_SECONDS = 180;

/**
 * A squad's heist as one job with parts (Phase 46.3): the hacker opens the locks, the enforcer
 * holds the room, the lookout watches the street and the driver waits at the door with the engine
 * running. The plan is only a plan: anybody may do anything, but a crew that comes out to a waiting
 * car is paid a bonus for its driver.
 * Pattern: Observer (of the heist events) — Why: locks, bags and banking know nothing of crews;
 * this follows what a squad's members do and tells each of them their part.
 */
export class CrewHeist {
  private readonly jobs = new Map<number, Job>();
  /** Who rode with which driver last, and when (ticks). */
  private readonly rides = new Map<Player, { readonly driver: Player; readonly tick: number }>();

  constructor(
    private readonly match: MatchApi,
    private readonly settings: () => Settings,
    events: HeistEvents,
    private readonly members: (squad: number) => readonly Player[],
    /** Whether this player carries cash out of a bank right now. */
    private readonly carries: (player: Player) => boolean,
    private readonly pay: (driver: Player, amount: number) => void,
    private readonly active: () => boolean,
  ) {
    events.subscribe((e) => {
      if (!this.settings().enabled || !this.active()) return;
      if (e.type === 'lock_opened' && e.player && e.player.squad > 0)
        this.begin(e.player.squad, e.vault.spec.bank);
      else if (e.type === 'heist_complete') this.finish(e.player, e.take ?? 0);
    });
  }

  jobOf(squad: number): Readonly<Job> | undefined {
    return this.jobs.get(squad);
  }

  reset(): void {
    this.jobs.clear();
    this.rides.clear();
  }

  forget(player: Player): void {
    this.rides.delete(player);
  }

  /** Every half second: where each crew is, who rides with whom. */
  onTick(): void {
    if (this.jobs.size === 0 || this.match.tick % Math.ceil(this.match.tickRate / 2) !== 0) return;
    for (const [squad, job] of this.jobs) {
      const crew = this.members(squad);
      const carrying = crew.filter((p) => p.alive && this.carries(p));
      for (const p of crew) this.ride(p);
      const riding = carrying.filter((p) => p.vehicleId !== 0);
      job.stage = carrying.length === 0 ? 'inside' : riding.length > 0 ? 'away' : 'pickup';
      if (job.stage !== 'inside') job.since = this.match.tick;
      if (this.match.tick - job.since > STALE_SECONDS * this.match.tickRate) {
        this.end(squad, crew);
        continue;
      }
      this.tell(job, crew);
    }
  }

  private begin(squad: number, bank: string): void {
    const now = this.match.tick;
    const job = this.jobs.get(squad);
    if (job?.bank === bank) {
      job.since = now;
      return;
    }
    const door = this.doorOf(bank);
    if (door) this.jobs.set(squad, { bank, door, stage: 'inside', told: '', since: now });
  }

  /** Where the car should stand: the street spot nearest the bank's terminal outside. */
  private doorOf(bank: string): { x: number; z: number } | undefined {
    const { anchors = [], spawns } = this.match.map;
    const terminal = anchors.find((a) => a.kind === 'intel_terminal' && a.bank === bank);
    if (!terminal) return undefined;
    let best: { x: number; z: number } = terminal;
    let near = Infinity;
    for (const s of spawns) {
      const d = Math.hypot(s.x - terminal.x, s.z - terminal.z);
      if (d < near) {
        near = d;
        best = { x: s.x, z: s.z };
      }
    }
    return best;
  }

  private ride(player: Player): void {
    if (player.vehicleId === 0) return;
    const at = this.match.garage.get(player.vehicleId)?.driver;
    const driver = at ? this.match.getPlayer(at) : undefined;
    if (driver && driver !== player && driver.squad === player.squad)
      this.rides.set(player, { driver, tick: this.match.tick });
  }

  private finish(player: Player, take: number): void {
    const { rideSeconds, driverCut } = this.settings();
    const ride = this.rides.get(player);
    this.rides.delete(player);
    if (ride && this.match.tick - ride.tick <= rideSeconds * this.match.tickRate) {
      const cut = Math.round(take * driverCut);
      // On top of the take, not out of it: waiting outside must never cost the others.
      if (cut > 0 && this.match.getPlayer(ride.driver.id) === ride.driver) {
        this.pay(ride.driver, cut);
        this.match.sendJson(ride.driver, { t: 'crew_cut', amount: cut, from: player.name });
      }
    }
    const crew = this.members(player.squad);
    if (player.squad > 0 && !crew.some((p) => p !== player && p.alive && this.carries(p)))
      this.end(player.squad, crew);
  }

  private end(squad: number, crew: readonly Player[]): void {
    const job = this.jobs.get(squad);
    if (!this.jobs.delete(squad) || !job) return;
    for (const p of crew)
      this.match.sendJson(p, {
        t: 'crew',
        bank: job.bank,
        stage: 'done',
        at: job.door,
        car: false,
      });
  }

  private tell(job: Job, crew: readonly Player[]): void {
    const reach = this.settings().doorRange;
    const car = crew.some((p) => {
      const c = p.vehicleId !== 0 ? this.match.garage.get(p.vehicleId) : undefined;
      return (
        c?.driver === p.id && Math.hypot(c.state.x - job.door.x, c.state.z - job.door.z) <= reach
      );
    });
    const roles = crew.map((p) => `${p.id}${p.role ?? ''}`).join();
    const told = `${job.stage}${String(car)}${roles}`;
    if (told === job.told) return;
    job.told = told;
    const free = (role: SquadRole) => !crew.some((p) => p.role === role);
    for (const p of crew)
      this.match.sendJson(p, {
        t: 'crew',
        bank: job.bank,
        stage: job.stage,
        at: job.door,
        car,
        ...(free('driver') ? { missing: 'driver' as const } : {}),
      });
  }
}
