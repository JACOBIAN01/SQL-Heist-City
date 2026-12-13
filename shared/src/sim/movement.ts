import { colliderGridFor } from '../world/ColliderGrid';
import { groundAt } from '../world/ground';
import type { Aabb, GameMap } from '../world/map';
import type { MovementSettings } from '../config/movement';
import { stepCover } from './cover';
import type { CarFootprint } from './vehicle';
import { Button, SIM_HZ, hasButton, type InputCommand } from './input';

/** Physical state that movement changes. Mutated in place: this is the hot path (no per-tick allocation). */
export interface BodyState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  onGround: boolean;
  crouching: boolean;
  /** Simulation steps left on the ground after being knocked down; 0 on your feet. */
  down: number;
  /** Back to a wall or a car (42.2): 0, or which way is out (see cover.ts). */
  cover: number;
  /** Leaning out of cover, cm along it; positive to the left of the way out. */
  lean: number;
}

export function createBody(x: number, y: number, z: number): BodyState {
  return {
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    onGround: true,
    crouching: false,
    down: 0,
    cover: 0,
    lean: 0,
  };
}

export function copyBody(from: BodyState, to: BodyState): void {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
  to.vx = from.vx;
  to.vy = from.vy;
  to.vz = from.vz;
  to.onGround = from.onGround;
  to.crouching = from.crouching;
  to.down = from.down;
  to.cover = from.cover;
  to.lean = from.lean;
}

const NO_CARS: readonly CarFootprint[] = [];

/** Most steps the wire can carry (one byte). */
const MAX_DOWN_STEPS = 255;
/** The last steps on the ground are spent getting up: others see the body rise. */
export const RISE_STEPS = 36;

/** Throws a body off its feet with this velocity (m/s). It lies still for `downSeconds`, then can move again. */
export function knockDown(
  body: BodyState,
  vx: number,
  vy: number,
  vz: number,
  cfg: MovementSettings,
): void {
  body.cover = 0;
  body.lean = 0;
  body.down = Math.min(MAX_DOWN_STEPS, Math.round(cfg.downSeconds * SIM_HZ));
  body.vx = vx;
  body.vy = Math.max(body.vy, vy);
  body.vz = vz;
}

/**
 * Boxes near the body this step. Reused across calls (the simulation is
 * single-threaded and synchronous), so stepping allocates nothing.
 */
const nearby: Aabb[] = [];
/** Search radius (m) around the body: its half-width plus the furthest it can move in one step, with room to spare. */
const NEARBY_RADIUS = 1.6;

/** Gap left between the body and what it touches, so float error never leaves it "inside". */
const EPS = 1e-4;

export const bodyHeight = (body: BodyState, cfg: MovementSettings): number =>
  body.crouching ? cfg.crouchHeight : cfg.standHeight;

function hits(
  boxes: readonly Aabb[],
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
): Aabb | undefined {
  for (const b of boxes) {
    if (
      x - r < b.maxX &&
      x + r > b.minX &&
      y < b.maxY &&
      y + h > b.minY &&
      z - r < b.maxZ &&
      z + r > b.minZ
    ) {
      return b;
    }
  }
  return undefined;
}

/**
 * Advances one body by one fixed tick of input. Pure apart from mutating
 * `body`, and shared by the server (authority) and the client (prediction):
 * same code + same inputs = same result, which is what keeps prediction
 * honest (docs/Architecture.md, netcode).
 */
export function stepBody(
  body: BodyState,
  cmd: InputCommand,
  dt: number,
  map: GameMap,
  cfg: MovementSettings,
  /** Multiplies top speed: 1 normally, less when carrying cash (docs/gameplay.md). */
  speedScale = 1,
  /** Cars to take cover behind (they are not in the map). */
  cars: Iterable<CarFootprint> = NO_CARS,
): void {
  colliderGridFor(map).query(
    body.x - NEARBY_RADIUS,
    body.z - NEARBY_RADIUS,
    body.x + NEARBY_RADIUS,
    body.z + NEARBY_RADIUS,
    nearby,
  );
  const boxes = nearby;
  const r = cfg.radius;
  if (body.down > 0) {
    tumble(body, dt, boxes, map, cfg);
    return;
  }

  // Wanted horizontal velocity from the stick, relative to where we face.
  const mx = cmd.moveX / 127;
  const my = cmd.moveY / 127;
  const sin = Math.sin(cmd.yaw);
  const cos = Math.cos(cmd.yaw);
  let wx = my * -sin + mx * cos;
  let wz = my * -cos + mx * -sin;
  const len = Math.sqrt(wx * wx + wz * wz);
  if (len > 1) {
    wx /= len;
    wz /= len;
  }
  const cover = stepCover(body, cmd, wx, wz, dt, map, cars, cfg);

  // Crouch: standing back up needs headroom.
  const wantCrouch = cover ? cover.crouch : hasButton(cmd.buttons, Button.Crouch);
  if (wantCrouch) body.crouching = true;
  else if (body.crouching && !hits(boxes, body.x, body.y, body.z, r, cfg.standHeight)) {
    body.crouching = false;
  }
  const h = bodyHeight(body, cfg);

  const speed =
    (body.crouching
      ? cfg.crouchSpeed
      : hasButton(cmd.buttons, Button.Sprint) && !hasButton(cmd.buttons, Button.Aim)
        ? cfg.sprintSpeed
        : cfg.walkSpeed) * speedScale;
  if (cover) {
    body.vx = cover.vx;
    body.vz = cover.vz;
  } else {
    const accel = (body.onGround ? cfg.groundAccel : cfg.airAccel) * dt;
    body.vx = approach(body.vx, wx * speed, accel);
    body.vz = approach(body.vz, wz * speed, accel);
  }

  // Vertical: jump, gravity.
  if (body.onGround && hasButton(cmd.buttons, Button.Jump) && !body.crouching) {
    const ledge = len > 0.1 ? ledgeAhead(body, boxes, wx / len, wz / len, cfg) : 0;
    // Toward a low wall the same jump carries you just over its top: a vault.
    body.vy = Math.max(cfg.jumpSpeed, Math.sqrt(2 * cfg.gravity * ledge));
    body.onGround = false;
  }
  body.vy = Math.max(-cfg.terminalSpeed, body.vy - cfg.gravity * dt);
  const falling = body.onGround ? 0 : -body.vy;

  moveHorizontal(body, 'x', body.vx * dt, boxes, r, h, cfg);
  moveHorizontal(body, 'z', body.vz * dt, boxes, r, h, cfg);
  moveVertical(body, body.vy * dt, boxes, r, h, map);
  if (body.onGround && falling >= cfg.hardLanding) knockDown(body, body.vx, 0, body.vz, cfg);
}

/** Off your feet: no control, sliding to a stop, until the count runs out. */
function tumble(
  body: BodyState,
  dt: number,
  boxes: readonly Aabb[],
  map: GameMap,
  cfg: MovementSettings,
): void {
  body.down--;
  const h = bodyHeight(body, cfg);
  if (body.onGround) {
    const speed = Math.sqrt(body.vx * body.vx + body.vz * body.vz);
    const keep = speed > 0 ? Math.max(0, speed - cfg.downFriction * dt) / speed : 0;
    body.vx *= keep;
    body.vz *= keep;
  }
  body.vy = Math.max(-cfg.terminalSpeed, body.vy - cfg.gravity * dt);
  moveHorizontal(body, 'x', body.vx * dt, boxes, cfg.radius, h, cfg);
  moveHorizontal(body, 'z', body.vz * dt, boxes, cfg.radius, h, cfg);
  moveVertical(body, body.vy * dt, boxes, cfg.radius, h, map);
}

/** A slope falling away by less than this (m) in one step is walked down, not fallen off. */
const SLOPE_HOLD = 0.12;

/** How far in front of the body (m) a ledge still counts as "run at it and jump". */
const LEDGE_REACH = 0.9;
/** Clearance over the top (m): enough to carry the body onto it. */
const LEDGE_CLEARANCE = 0.2;

/** Height (m, above the feet) a jump must reach to clear a low ledge ahead with room to stand on; 0 without one. */
function ledgeAhead(
  body: BodyState,
  boxes: readonly Aabb[],
  dx: number,
  dz: number,
  cfg: MovementSettings,
): number {
  const ax = body.x + dx * LEDGE_REACH;
  const az = body.z + dz * LEDGE_REACH;
  let top = 0;
  // Look along the way there, so a thin rail just in front is not stepped over by the check.
  for (const t of [0.5, 1]) {
    const x = body.x + dx * LEDGE_REACH * t;
    const z = body.z + dz * LEDGE_REACH * t;
    for (const b of boxes) {
      if (x - cfg.radius >= b.maxX || x + cfg.radius <= b.minX) continue;
      if (z - cfg.radius >= b.maxZ || z + cfg.radius <= b.minZ) continue;
      if (b.minY >= body.y + cfg.standHeight) continue;
      top = Math.max(top, b.maxY - body.y);
    }
  }
  if (top <= cfg.stepHeight || top > cfg.vaultHeight) return 0;
  if (hits(boxes, ax, body.y + top + EPS, az, cfg.radius, cfg.standHeight)) return 0;
  return top + LEDGE_CLEARANCE;
}

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(target, current + maxDelta);
  return Math.max(target, current - maxDelta);
}

function moveHorizontal(
  body: BodyState,
  axis: 'x' | 'z',
  delta: number,
  boxes: readonly Aabb[],
  r: number,
  h: number,
  cfg: MovementSettings,
): void {
  if (delta === 0) return;
  const next = body[axis] + delta;
  const nx = axis === 'x' ? next : body.x;
  const nz = axis === 'z' ? next : body.z;
  const hit = hits(boxes, nx, body.y, nz, r, h);
  if (!hit) {
    body[axis] = next;
    return;
  }

  // Walk up a low ledge instead of stopping at it.
  if (body.onGround) {
    const lift = hit.maxY - body.y + EPS;
    if (lift <= cfg.stepHeight && !hits(boxes, nx, body.y + lift, nz, r, h)) {
      body[axis] = next;
      body.y += lift;
      return;
    }
  }

  // Blocked: rest against the face and lose speed along this axis.
  body[axis] =
    delta > 0
      ? (axis === 'x' ? hit.minX : hit.minZ) - r - EPS
      : (axis === 'x' ? hit.maxX : hit.maxZ) + r + EPS;
  // Rising over it in a moment (a vault): held at the face, but the run carries on over the top.
  if (body.vy > 0 && body.y + (body.vy * body.vy) / (2 * cfg.gravity) > hit.maxY) return;
  if (axis === 'x') body.vx = 0;
  else body.vz = 0;
}

function moveVertical(
  body: BodyState,
  delta: number,
  boxes: readonly Aabb[],
  r: number,
  h: number,
  map: GameMap,
): void {
  const stood = body.onGround;
  body.onGround = false;
  body.y += delta;

  // Several boxes can overlap at once (stairs): resolve against the extreme one.
  let top = -Infinity;
  let bottom = Infinity;
  let touching = false;
  for (const b of boxes) {
    if (
      body.x - r < b.maxX &&
      body.x + r > b.minX &&
      body.y < b.maxY &&
      body.y + h > b.minY &&
      body.z - r < b.maxZ &&
      body.z + r > b.minZ
    ) {
      touching = true;
      top = Math.max(top, b.maxY);
      bottom = Math.min(bottom, b.minY);
    }
  }
  if (touching) {
    if (delta <= 0) {
      body.y = top;
      body.onGround = true;
    } else {
      body.y = bottom - h - EPS;
    }
    body.vy = 0;
  }
  const ground = groundAt(map, body.x, body.z);
  // Walking down a slope keeps the feet on it instead of dropping in small falls.
  const downhill = stood && ground > 0 && body.vy <= 0 && body.y - ground < SLOPE_HOLD;
  if (body.y <= ground || downhill) {
    body.y = ground;
    body.vy = Math.max(0, body.vy);
    body.onGround = true;
  }

  // Safety net: the walls keep players in, but never trust a single check.
  const limit = map.halfSize - r;
  body.x = Math.max(-limit, Math.min(limit, body.x));
  body.z = Math.max(-limit, Math.min(limit, body.z));
}

/** A command with no keys held, e.g. to let a body settle. */
export function idleCommand(seq: number, yaw = 0): InputCommand {
  return { seq, moveX: 0, moveY: 0, yaw, pitch: 0, buttons: 0, viewLagMs: 0 };
}
