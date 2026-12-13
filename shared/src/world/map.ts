import type { VehicleKind } from '../config/vehicles';
import type { CityLayout } from './city/CityLayout';
import type { Ground } from './ground';

/**
 * Static world geometry shared by server (collisions, line of sight) and
 * client (rendering). One definition means what you see is what blocks you.
 * Axis-aligned boxes only: cheap to test and enough for a blocky city.
 */
export interface Aabb {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
}

/**
 * Drives the client's material only; the server treats every kind the same.
 * `shell` (a city building) and `kerb` (a sidewalk) are drawn with kit
 * pieces once the city kit has loaded; until then, or without it, as boxes.
 * `furniture` is a solid bank fitting, drawn with the interior kit the same way. `ramp` is the
 * inside of a ramp: never drawn, its surface is (see world/ground.ts).
 */
export type MapBoxKind =
  | 'wall'
  | 'building'
  | 'interior'
  | 'crate'
  | 'step'
  | 'cover'
  | 'shell'
  | 'kerb'
  | 'furniture'
  | 'ramp';

export interface MapBox extends Aabb {
  readonly kind: MapBoxKind;
}

export interface SpawnPoint {
  readonly x: number;
  readonly z: number;
  /** Facing, radians. */
  readonly yaw: number;
}

/**
 * Things a player can use by pressing F next to them. Positions are world
 * coordinates; what each kind does is decided server-side (InteractionService),
 * the client only shows a prompt when one is close.
 */
export type AnchorKind =
  'elevator' | 'vault_console' | 'safehouse' | 'shop' | 'job_board' | 'intel_terminal';

export interface MapAnchor {
  /** Unique within the map, e.g. "bank-1:lift:0". */
  readonly id: string;
  readonly kind: AnchorKind;
  readonly x: number;
  /** Floor level the anchor stands on. */
  readonly y: number;
  readonly z: number;
  /** Horizontal reach, m. */
  readonly radius: number;
  /** Bank this belongs to, when it belongs to one. */
  readonly bank?: string;
  readonly storey: number;
}

/** How far above or below an anchor a player may be and still use it (one storey is 3 m). */
export const ANCHOR_REACH_Y = 1.5;

/** A blocker that exists while its vault is closed (the vault door). Kept out of `boxes`; see world/variant.ts. */
export interface MapDoor {
  readonly id: string;
  readonly box: MapBox;
}

export interface LootSpot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A pile of loose cash in a bank's offices, laid out again at the start of every round. */
export interface MapCashSpot extends LootSpot {
  /** The bank's tier: decides how much cash lies here. */
  readonly tier: number;
}

/** A vault: locks guard the door, and loot appears at `loot` spots once it opens. */
export interface MapVault {
  readonly id: string;
  readonly bank: string;
  /** Bank tier 1–5: decides the lock questions and the loot. */
  readonly tier: number;
  readonly doorId: string;
  /** The anchor where players work the locks. */
  readonly consoleId: string;
  readonly loot: readonly LootSpot[];
}

/** A car standing somewhere when the round starts (the server owns it from then on). */
export interface ParkedCar {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly kind: VehicleKind;
  /** Picks the look within the kind (the client maps kind + variant to a model). */
  readonly variant: number;
}

/** A bank built from a layout (BANK_LAYOUTS by tier), placed with its centre here. */
export interface PlacedBank {
  readonly tier: number;
  readonly x: number;
  readonly z: number;
}

export interface GameMap {
  readonly id: string;
  /** The ground spans [-halfSize, halfSize] on x and z: flat at y = 0, but for what `ground` says. */
  readonly halfSize: number;
  /** Hills and ramps (Phase 47); a map without any is flat. Ask `groundAt`. */
  readonly ground?: Ground;
  readonly boxes: readonly MapBox[];
  readonly spawns: readonly SpawnPoint[];
  /** Where the dead come back (the hospital). Without it they respawn at `spawns` like new players. */
  readonly respawns?: readonly SpawnPoint[];
  /** Where police cars may appear; `spawns` without it. */
  readonly patrolSpots?: readonly SpawnPoint[];
  /** Where sandbox target dummies stand (optional). */
  readonly dummies?: readonly SpawnPoint[];
  /** Usable spots (elevators, vault consoles, safehouses). */
  readonly anchors?: readonly MapAnchor[];
  /** Players start with no gun and earn them (heist maps); otherwise everyone holds the sandbox rifle. */
  readonly unarmedStart?: boolean;
  /** No starter pistol either: the tutorial teaches how the first gun is earned. */
  readonly noStarterGun?: boolean;
  readonly doors?: readonly MapDoor[];
  readonly vaults?: readonly MapVault[];
  /** Loose cash in bank offices (12.1). */
  readonly cashSpots?: readonly MapCashSpot[];
  /** Banks with a real interior: the client dresses them (furniture) from their layouts. */
  readonly banks?: readonly PlacedBank[];
  /** Cars parked at the start of each round. */
  readonly parkedCars?: readonly ParkedCar[];
  /** The layout a generated city was compiled from; the client builds its art from it. */
  readonly city?: CityLayout;
}

/** Whether a body at (x, y, z) is close enough to use the anchor. */
export function anchorInReach(anchor: MapAnchor, x: number, y: number, z: number): boolean {
  return (
    Math.abs(y - anchor.y) <= ANCHOR_REACH_Y &&
    Math.hypot(x - anchor.x, z - anchor.z) <= anchor.radius
  );
}

/** The nearest anchor a body can use, if any. */
export function nearestAnchor(
  map: GameMap,
  x: number,
  y: number,
  z: number,
): MapAnchor | undefined {
  let best: MapAnchor | undefined;
  let bestDistance = Infinity;
  for (const a of map.anchors ?? []) {
    if (!anchorInReach(a, x, y, z)) continue;
    const d = Math.hypot(x - a.x, z - a.z);
    if (d < bestDistance) {
      best = a;
      bestDistance = d;
    }
  }
  return best;
}

export const findAnchor = (map: GameMap, id: string): MapAnchor | undefined =>
  map.anchors?.find((a) => a.id === id);

/** Box from its footprint centre, ground-relative bottom and size. */
export function box(
  kind: MapBoxKind,
  x: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  bottom = 0,
): MapBox {
  return {
    kind,
    minX: x - width / 2,
    maxX: x + width / 2,
    minY: bottom,
    maxY: bottom + height,
    minZ: z - depth / 2,
    maxZ: z + depth / 2,
  };
}
