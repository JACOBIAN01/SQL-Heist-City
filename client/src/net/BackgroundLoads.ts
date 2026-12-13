/** One asset that the game can do without for a while. */
interface Job {
  readonly name: string;
  readonly load: () => Promise<void>;
  tries: number;
}

/** A failed download is tried this often in all. */
const TRIES = 3;
/** Wait before trying again (ms), doubled each time. */
const RETRY_MS = 1500;

/**
 * Downloads that wait until the game is playable, then run one at a time in the order added, so the
 * parts you need first are not slowed by the parts you will see later (40.2).
 * Pattern: Queue of commands — Why: each asset keeps its own "what to do when it arrives"; this only
 * decides when, and tries again when the school network drops one.
 */
export class BackgroundLoads {
  private readonly jobs: Job[] = [];
  private running = false;
  private started = false;

  constructor(
    private readonly wait: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  /** `load` fetches the asset and puts it to use. */
  add(name: string, load: () => Promise<void>): void {
    this.jobs.push({ name, load, tries: 0 });
    if (this.started) void this.run();
  }

  /** How many are still to come. */
  get pending(): number {
    return this.jobs.length;
  }

  /** The game is playable: start downloading. */
  start(): void {
    this.started = true;
    void this.run();
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    for (let job = this.jobs[0]; job; job = this.jobs[0]) {
      try {
        await job.load();
      } catch (error) {
        job.tries++;
        if (job.tries < TRIES) {
          await this.wait(RETRY_MS * 2 ** (job.tries - 1));
          continue;
        }
        console.warn(`${job.name} unavailable`, error);
      }
      this.jobs.shift();
    }
    this.running = false;
  }
}
