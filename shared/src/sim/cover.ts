import type { MovementSettings } from '../config/movement';
import { colliderGridFor } from '../world/ColliderGrid';
import type { Aabb, GameMap } from '../world/map';
import { Button, hasButton, type InputCommand } from './input';
import type { BodyState } from './movement';
import { CAR_HULL, type CarFootprint } from './vehicle';

/**
 * Taking cover (42.2): hold your back to a wall, a counter or a car, slide along it, lean out to
 * shoot. It is part of the shared movement step, so the server and the player's own screen agree.
 * Everything it remembers is in two whole numbers on the body (`cover`, `lean`), which the wire
 * carries exactly.
 */

/** How far (m, from the middle of the body) a surface can be to take cover at it, and to keep it. */
const TAKE_REACH = 1.3;
const KEEP_REACH = 0.75;
/** Heights (m above the feet) looked at: is there something at all, and does it cover a standing body? */
const LOW_LOOK = 0.6;
const HIGH_LOOK = 1.4;
/** The end of a wall must be this close (m) to lean round it, and leaning moves the body this far (cm). */
const EDGE_REACH = 0.6;
const LEAN_CM = 85;
/** Leaning speed, cm a step: the whole way takes about a fifth of a second. */
const LEAN_STEP = 7;
/** Pressing this much away from the wall (0–1) leaves it. */
const LEAVE = 0.7;
/** Gap kept to the surface (m), and how fast the body closes it (m/s). */
const GAP = 0.02;
const CLOSE_IN = 5;
/** Directions a cover's normal can have: one byte (0 is "no cover"), and a whole number each quarter turn. */
const TURNS = 252;

export interface Surface {
  distance: number;
  /** Unit normal, pointing away from the surface. */
  nx: number;
  nz: number;
}

/** What the cover step wants of the body this tick. */
export interface CoverMove {
  vx: number;
  vz: number;
  crouch: boolean;
}

const near: Aabb[] = [];

/** Where a horizontal ray meets a rectangle: the distance and which side; undefined when it misses. */
function meet(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number,
  reach: number,
): Surface | undefined {
  let tMin = -Infinity;
  let tMax = reach;
  let nx = 0;
  let nz = 0;
  for (const axis of [0, 1] as const) {
    const o = axis === 0 ? ox : oz;
    const d = axis === 0 ? dx : dz;
    const lo = axis === 0 ? minX : minZ;
    const hi = axis === 0 ? maxX : maxZ;
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return undefined;
      continue;
    }
    const enter = (d > 0 ? lo - o : hi - o) / d;
    const leave = (d > 0 ? hi - o : lo - o) / d;
    if (enter > tMin) {
      tMin = enter;
      nx = axis === 0 ? -Math.sign(d) : 0;
      nz = axis === 1 ? -Math.sign(d) : 0;
    }
    if (leave < tMax) tMax = leave;
    if (tMin > tMax) return undefined;
  }
  return tMin >= 0 ? { distance: tMin, nx, nz } : undefined;
}

/** The nearest wall or car along a flat ray at height `y`. */
export function surfaceAhead(
  map: GameMap,
  cars: Iterable<CarFootprint>,
  x: number,
  y: number,
  z: number,
  dx: number,
  dz: number,
  reach: number,
): Surface | undefined {
  let best: Surface | undefined;
  const n = colliderGridFor(map).query(x - reach, z - reach, x + reach, z + reach, near);
  for (let i = 0; i < n; i++) {
    const b = near[i] as Aabb;
    if (y < b.minY || y > b.maxY) continue;
    const hit = meet(x, z, dx, dz, b.minX, b.minZ, b.maxX, b.maxZ, best?.distance ?? reach);
    if (hit) best = hit;
  }
  if (y > CAR_HULL.top) return best;
  for (const { state, spec } of cars) {
    const px = x - state.x;
    const pz = z - state.z;
    const far = reach + spec.length;
    // Only a car standing still is cover: nobody leans on one that drives off.
    if (state.speed !== 0 || px * px + pz * pz > far * far) continue;
    const fx = -Math.sin(state.yaw);
    const fz = -Math.cos(state.yaw);
    const hl = spec.length / 2;
    const hw = spec.width / 2;
    // Into the car's frame: along its forward, and along its right (−fz, fx).
    const hit = meet(
      px * fx + pz * fz,
      px * -fz + pz * fx,
      dx * fx + dz * fz,
      dx * -fz + dz * fx,
      -hl,
      -hw,
      hl,
      hw,
      best?.distance ?? reach,
    );
    if (hit)
      best = {
        distance: hit.distance,
        nx: hit.nx * fx - hit.nz * fz,
        nz: hit.nx * fz + hit.nz * fx,
      };
  }
  return best;
}

const toCover = (nx: number, nz: number): number =>
  1 + (Math.round((Math.atan2(nz, nx) / (Math.PI * 2)) * TURNS + TURNS) % TURNS);

/** The way out from a body's cover: its unit normal. */
export function coverNormal(cover: number): { x: number; z: number } {
  const a = ((cover - 1) / TURNS) * Math.PI * 2;
  return { x: Math.cos(a), z: Math.sin(a) };
}

function letGo(body: BodyState): undefined {
  body.cover = 0;
  body.lean = 0;
  return undefined;
}

/** Looks for something to hide behind: where the body is going or facing first, then all round. */
function take(
  body: BodyState,
  wx: number,
  wz: number,
  yaw: number,
  map: GameMap,
  cars: Iterable<CarFootprint>,
): Surface | undefined {
  const first = wx || wz ? Math.atan2(wz, wx) : Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
  let best: Surface | undefined;
  for (let i = 0; i < 8; i++) {
    const a = first + (i * Math.PI) / 4;
    const hit = surfaceAhead(
      map,
      cars,
      body.x,
      body.y + LOW_LOOK,
      body.z,
      Math.cos(a),
      Math.sin(a),
      best?.distance ?? TAKE_REACH,
    );
    if (hit) best = hit;
    if (best && i === 0) return best;
  }
  return best;
}

/**
 * One step in cover, while the Cover button is held down by the player's wish to be in it.
 * Undefined when not in cover: the body then moves as usual.
 */
export function stepCover(
  body: BodyState,
  cmd: InputCommand,
  /** Wanted direction of travel, at most length 1. */
  wx: number,
  wz: number,
  dt: number,
  map: GameMap,
  cars: Iterable<CarFootprint>,
  cfg: MovementSettings,
): CoverMove | undefined {
  if (
    !hasButton(cmd.buttons, Button.Cover) ||
    hasButton(cmd.buttons, Button.Jump) ||
    !body.onGround
  )
    return letGo(body);
  if (body.cover === 0) {
    const found = take(body, wx, wz, cmd.yaw, map, cars);
    if (!found || wx * found.nx + wz * found.nz > LEAVE) return undefined;
    body.cover = toCover(found.nx, found.nz);
    body.lean = 0;
  }
  const { x: nx, z: nz } = coverNormal(body.cover);
  if (wx * nx + wz * nz > LEAVE) return letGo(body);
  // Along the surface, and where the body stands when it is not leaning.
  const tx = -nz;
  const tz = nx;
  const homeX = body.x - (tx * body.lean) / 100;
  const homeZ = body.z - (tz * body.lean) / 100;
  const look = (along: number, height: number, reach: number) =>
    surfaceAhead(
      map,
      cars,
      homeX + tx * along,
      body.y + height,
      homeZ + tz * along,
      -nx,
      -nz,
      reach,
    );
  const wall = look(0, LOW_LOOK, TAKE_REACH);
  if (!wall) return letGo(body);

  const high = look(0, HIGH_LOOK, TAKE_REACH) !== undefined;
  const peeking = hasButton(cmd.buttons, Button.Aim) || hasButton(cmd.buttons, Button.Fire);
  let lean = 0;
  if (peeking && high) {
    // The side already leant to, else the one the player looks toward.
    const toward = -Math.sin(cmd.yaw) * tx - Math.cos(cmd.yaw) * tz;
    const side = body.lean !== 0 ? Math.sign(body.lean) : toward >= 0 ? 1 : -1;
    for (const s of [side, -side])
      if (lean === 0 && !look(s * EDGE_REACH, HIGH_LOOK, KEEP_REACH)) lean = s * LEAN_CM;
  }
  const before = body.lean;
  body.lean += Math.max(-LEAN_STEP, Math.min(LEAN_STEP, lean - body.lean));

  let along = 0;
  if (!peeking && body.lean === 0) {
    along = (wx * tx + wz * tz) * cfg.coverSpeed;
    // Stops where the cover ends, still behind it.
    if (along !== 0 && !look(along * dt + Math.sign(along) * 0.05, LOW_LOOK, TAKE_REACH)) along = 0;
  }
  const side = along + (body.lean - before) / 100 / dt;
  const gap = wall.distance - cfg.radius - GAP;
  const inward = Math.max(-CLOSE_IN, Math.min(CLOSE_IN, gap / dt));
  return {
    vx: tx * side - nx * inward,
    vz: tz * side - nz * inward,
    crouch: !high && !peeking,
  };
}
