import { createHash } from 'node:crypto';

/**
 * What a teacher's solution printed for an input, remembered so that students who draw the same
 * values share one run. Least recently used entries go first once `capacity` is reached.
 */
export class OutputCache {
  private readonly entries = new Map<string, string>();

  constructor(private readonly capacity = 5000) {}

  static key(language: string, solution: string, input: string): string {
    return createHash('sha256').update(`${language}\0${solution}\0${input}`).digest('hex');
  }

  get(key: string): string | undefined {
    const value = this.entries.get(key);
    if (value === undefined) return undefined;
    this.entries.delete(key);
    this.entries.set(key, value);
    return value;
  }

  set(key: string, value: string): void {
    this.entries.delete(key);
    this.entries.set(key, value);
    while (this.entries.size > this.capacity) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  get size(): number {
    return this.entries.size;
  }
}
