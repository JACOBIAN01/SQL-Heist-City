import { Vector3 } from 'three';
import type { GameEvent } from '@heist/shared';
import type { PointName } from './Ragdoll';

/** What put somebody down: where it met them and how fast it throws that part (m/s). */
export interface Blow {
  readonly to: PointName;
  readonly velocity: Vector3;
}

type Place = { readonly x: number; readonly y: number; readonly z: number };

/** Speeds (m/s) given to the part that was hit. Bullets push far less than films say, and still show. */
const PUSH = { body: 4.2, head: 3.4, punch: 3, blast: 9, car: 7 } as const;
const BLAST_REACH = 14;
/** A blow older than this (ms) is not why they went down now. */
const FRESH_MS = 400;

/**
 * Remembers who was just hit by what, for the moment the server says it was the end of them.
 * Why: the kill event names only two players; the direction is in the shot that came before it.
 */
export class Blows {
  private readonly last = new Map<number, { blow: Blow; at: number }>();
  private blast: (Place & { at: number }) | undefined;

  constructor(private readonly placeOf: (id: number) => Place | undefined) {}

  onEvent(event: GameEvent, nowMs: number): void {
    if (event.e === 'blast') this.blast = { x: event.x, y: event.y, z: event.z, at: nowMs };
    else if (event.e === 'left') this.last.delete(event.id);
    else if (event.e === 'shot' && event.hit !== 'miss') {
      const from = this.placeOf(event.shooter);
      if (!from) return;
      const head = event.hit === 'head';
      const way = new Vector3(event.endX - from.x, 0, event.endZ - from.z);
      this.remember(
        event.target,
        head ? 'head' : 'chest',
        way,
        PUSH[head ? 'head' : 'body'],
        nowMs,
      );
    } else if (event.e === 'punch' && event.target) {
      const from = this.placeOf(event.by);
      const to = this.placeOf(event.target);
      if (from && to)
        this.remember(
          event.target,
          'head',
          new Vector3(to.x - from.x, 0, to.z - from.z),
          PUSH.punch,
          nowMs,
        );
    }
  }

  private remember(id: number, to: PointName, way: Vector3, speed: number, at: number): void {
    if (way.lengthSq() < 1e-6) return;
    this.last.set(id, { blow: { to, velocity: way.normalize().multiplyScalar(speed) }, at });
  }

  /** What put `victim` down just now; `byCar` when whoever did it was driving. */
  take(victim: number, killer: number, byCar: boolean, nowMs: number): Blow | undefined {
    const hit = this.last.get(victim);
    this.last.delete(victim);
    if (hit && nowMs - hit.at < FRESH_MS) return hit.blow;
    const at = this.placeOf(victim);
    if (!at) return undefined;
    const { blast } = this;
    if (blast && nowMs - blast.at < FRESH_MS) {
      const way = new Vector3(at.x - blast.x, 0, at.z - blast.z);
      const near = 1 - way.length() / BLAST_REACH;
      if (near > 0) {
        way.normalize().y = 0.7;
        return { to: 'chest', velocity: way.normalize().multiplyScalar(PUSH.blast * near) };
      }
    }
    const from = byCar ? this.placeOf(killer) : undefined;
    if (!from) return undefined;
    // A bumper takes the legs away.
    const way = new Vector3(at.x - from.x, 0, at.z - from.z).normalize();
    way.y = 0.25;
    return { to: 'pelvis', velocity: way.multiplyScalar(PUSH.car) };
  }
}
