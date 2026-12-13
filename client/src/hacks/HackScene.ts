import { findAnchor, type GameMap, type SolvedMessage, type VaultView } from '@heist/shared';
import type { CameraFeel } from '../render/CameraFeel';
import type { StreetEffects } from '../render/StreetEffects';
import { Blackout } from '../render/blackout';
import { DeliveryDrones } from './DeliveryDrones';
import type { Scene } from 'three';

type Place = { readonly x: number; readonly y: number; readonly z: number };

export interface HackSceneDeps {
  readonly scene: Scene;
  readonly map: GameMap;
  readonly effects: StreetEffects;
  readonly feel: Pick<CameraFeel, 'jolt'>;
  /** Where a player is now, yourself included; undefined when out of sight. */
  readonly placeOf: (id: number) => Place | undefined;
  /** Where you are. */
  readonly me: () => Place;
  readonly calm: () => boolean;
}

/** How far a cut power line reaches (m) and how long it lasts (s): a lock, and the whole vault. */
const CUT = { radius: 52, lock: 5, vault: 11 } as const;
/** A vault giving way is felt this far (m). */
const FELT = 28;

/**
 * What a right answer does to the world (45.3): the block goes dark when a lock gives way, the last
 * one blows out of the vault door, guns and ammo come by drone, a patched-up player glows.
 * Pattern: Facade — Why: the game passes on what the server said; which effects that takes is one
 * place to read and change.
 */
export class HackScene {
  readonly drones: DeliveryDrones;
  readonly blackout: Blackout;
  private seen: Map<string, number> | undefined;

  constructor(private readonly deps: HackSceneDeps) {
    this.drones = new DeliveryDrones(deps.scene, deps.effects);
    this.blackout = new Blackout(deps.calm);
  }

  onSolved(message: SolvedMessage): void {
    const place = () => this.deps.placeOf(message.id);
    if (message.what === 'supplies') this.drones.send(place);
    else {
      const at = place();
      if (at) this.deps.effects.heal(at.x, at.y, at.z);
    }
  }

  onVaults(vaults: readonly VaultView[]): void {
    const { map, effects, feel, me } = this.deps;
    const before = this.seen;
    this.seen = new Map(vaults.map((v) => [v.id, v.opened]));
    if (!before) return; // already open when we joined: nothing just happened
    for (const vault of vaults) {
      if (vault.opened <= (before.get(vault.id) ?? 0)) continue;
      const spec = map.vaults?.find((v) => v.id === vault.id);
      const console = spec && findAnchor(map, spec.consoleId);
      if (!console) continue;
      const done = vault.opened >= vault.locks;
      this.blackout.cut(console.x, console.z, CUT.radius, done ? CUT.vault : CUT.lock);
      if (!done) continue;
      const door = map.doors?.find((d) => d.id === spec.doorId);
      const box = door?.box;
      const at = box
        ? { x: (box.minX + box.maxX) / 2, y: console.y, z: (box.minZ + box.maxZ) / 2 }
        : console;
      effects.sparks(at.x, at.y + 1.2, at.z, 40, 7);
      for (let i = 0; i < 4; i++) effects.dust(at.x, at.y + 0.5 + i * 0.5, at.z);
      const from = me();
      const away = Math.hypot(at.x - from.x, at.y - from.y, at.z - from.z);
      if (away < FELT) feel.jolt(0.8 * (1 - away / FELT));
    }
  }

  update(dtSeconds: number): void {
    this.drones.update(dtSeconds);
    this.blackout.update(dtSeconds);
  }
}
