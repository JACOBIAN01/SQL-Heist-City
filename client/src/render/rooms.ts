import { Color, Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import {
  Fn,
  cameraPosition,
  float,
  mix,
  positionWorld,
  smoothstep,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import { powerLeft } from './blackout';

/** A building you can walk into: its outside walls, and its roof (m). */
export interface Room {
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
  readonly height: number;
  /** Which bank it is. */
  readonly tier?: number;
}

/** From this far behind the outside of a wall it is indoors: the outer half of the wall is not. */
const WALL = { from: 0.12, to: 0.32 };

/** The room nearest to you. The insides of banks are only drawn close by, so no other matters. */
const walls = uniform(new Vector4());
const roof = uniform(0);

/** The light in the rooms, by where it comes from: lamps above, walls around, the floor below. */
const CEILING = new Color(1.3, 1.22, 1.08);
const WALLS = new Color(0.72, 0.68, 0.6);
const FLOOR = new Color(1.2, 1.12, 0.98);
/** How strong it is. Rooms look the same at any hour, however wide the eye is open (setExposure). */
const strength = uniform(1);

/** Finds the room nearest to a place, for everything lit by it, and says which it is. Call it as the camera moves. */
export function lightRoomNear(rooms: readonly Room[], x: number, z: number): Room | undefined {
  let least = Infinity;
  let nearest: Room | undefined;
  for (const r of rooms) {
    const away = Math.hypot(
      Math.max(r.minX - x, 0, x - r.maxX),
      Math.max(r.minZ - z, 0, z - r.maxZ),
    );
    if (away >= least) continue;
    least = away;
    walls.value.set(r.minX, r.minZ, r.maxX, r.maxZ);
    roof.value = r.height;
    nearest = r;
  }
  return nearest;
}

/** The room last found: its walls and its roof. */
export const litRoom = { walls: walls.value, height: () => roof.value };

export function setRoomExposure(exposure: number): void {
  strength.value = 1 / exposure;
}

/** 1 for a place in a room, 0 under the sky. */
export const indoorsAt = Fn(([at]: [Node<'vec3'>]) => {
  const { x, y, z } = at;
  const deep = x
    .sub(walls.x)
    .min(walls.z.sub(x))
    .min(z.sub(walls.y).min(walls.w.sub(z)));
  return smoothstep(WALL.from, WALL.to, deep).mul(
    y.lessThan(roof.add(0.02)).select(float(1), float(0)),
  );
});

/** The same for the dot being drawn. */
export const indoors = () => indoorsAt(positionWorld);

/**
 * The lamps on the ceilings: squares on a grid, this far apart, the first half as far from the
 * walls. Every storey of every bank has the same (BankLayout.storeyHeight).
 */
export const CEILING_LAMPS = { apart: 4, half: 0.3, storey: 3, ceiling: 2.7 } as const;
/** How bright a lamp is to look at, and how much of its light arrives a metre below it. */
const LAMP = { glare: 7, power: 9 };
/** The share of the light that has been thrown back at least once. */
const BOUNCED = 0.62;
const LAMP_COLOUR = new Color(1, 0.94, 0.82);

/** How far a height is below the lamps of its storey (m). */
const belowLamps = (y: Node<'float'>) => {
  const { storey, ceiling } = CEILING_LAMPS;
  return y.add(0.02).div(storey).floor().mul(storey).add(ceiling).sub(y).max(0.05);
};
/** A place counted in lamps: whole numbers lie halfway between two of them. */
const inLamps = (xz: Node<'vec2'>) => xz.sub(walls.xy).div(CEILING_LAMPS.apart);
const dimmed = (light: Node<'vec3'>) =>
  light
    .mul(strength)
    .mul(powerLeft)
    .mul(mix(1, HUSHED, alarm));
const allAround = (up: Node<'float'>, down: Node<'float'>) =>
  mix(mix(uniform(WALLS), uniform(CEILING), up), uniform(FLOOR), down) as Node<'vec3'>;

/**
 * The light a surface in a room gathers: from the four lamps nearest to it, and what floor, walls
 * and ceiling throw back at each other.
 */
export const roomLight = Fn(([normal]: [Node<'vec3'>]) => {
  const up = smoothstep(0, 1, normal.y);
  const down = smoothstep(0, 1, normal.y.negate());
  const bounced = allAround(up, down).mul(BOUNCED);
  const { apart } = CEILING_LAMPS;
  // From the place to the nearest lamp on its lower side; the other one is a step further on.
  const first = inLamps(positionWorld.xz).sub(0.5).fract().negate().mul(apart).toVar();
  const above = belowLamps(positionWorld.y).toVar();
  const sum = float(0).toVar();
  for (const [i, j] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    const off = first.add(vec2(i * apart, j * apart)).toVar();
    const to = vec3(off.x, above, off.y).toVar();
    const far = to.length().max(1.1).toVar();
    // Gone where the next lamp takes its place, so that nothing jumps there.
    const share = off.div(apart).pow2().oneMinus().max(0).pow2();
    const facing = normal.dot(to).div(far).add(0.08).max(0);
    sum.addAssign(facing.mul(above.div(far)).mul(share.x).mul(share.y).div(far.mul(far)));
  }
  const lamps = dimmed(bounced.add(uniform(LAMP_COLOUR).mul(sum).mul(LAMP.power)) as Node<'vec3'>);
  // The alarm runs on batteries: it needs no power.
  return lamps.add(uniform(RED).mul(alarmLight(normal)).mul(alarm).mul(strength));
});

/** What a surface in a room mirrors in a direction: the lamps where they hang, and the walls. */
export const roomMirror = Fn(([dir, blur]: [Node<'vec3'>, Node<'float'>]) => {
  const edge = mix(float(0.25), float(1), blur);
  const up = smoothstep(0, edge, dir.y);
  const down = smoothstep(0, edge, dir.y.negate());
  const room = allAround(up, down).mul(0.6);
  // The ray meets the ceiling there; the rougher the surface, the wider the lamp is smeared.
  const far = belowLamps(positionWorld.y).div(dir.y.max(0.02)).toVar();
  const at = inLamps(positionWorld.xz.add(dir.xz.mul(far))).toVar();
  const { apart, half } = CEILING_LAMPS;
  const off = at.fract().sub(0.5).abs().mul(apart).sub(half).toVar();
  const smear = far.mul(blur).mul(0.9).add(0.03).toVar();
  const lit = smoothstep(smear.negate(), smear, off.x.max(off.y)).oneMinus();
  const thin = float(half).div(smear.add(half)).pow2();
  const reach = smoothstep(9, 22, far)
    .oneMinus()
    .mul(smoothstep(0.02, 0.1, dir.y));
  const lamps = lit.mul(thin).mul(reach).mul(LAMP.glare);
  const light = dimmed(room.add(uniform(LAMP_COLOUR).mul(lamps)) as Node<'vec3'>);
  // Steel has no colour of its own: it shows the sweep of an alarm only as it mirrors it.
  const sweep = alarmLight(dir).mul(alarm).mul(strength).mul(blur.mul(1.4).min(1));
  return light.add(uniform(RED).mul(sweep));
});

/**
 * The warning lights of a bank: a turning red lamp under every other crossing of its beams, on every
 * storey. They stand still and dark until its alarm rings.
 */
export const BEACONS = { apart: 8, below: 0.24, turns: 0.55 } as const;
const RED = new Color(1, 0.035, 0.02);
/** 0 quiet … 1 ringing, and how far the lamps have turned (rad). */
const alarm = uniform(0);
const turn = uniform(0);
/** How much of the light of the ceiling lamps is left while an alarm rings. */
const HUSHED = 0.45;

/** Rings the alarm of the room you are in, or stops it. It fades in and out. Call it every frame. */
export function ringAlarm(ringing: boolean, dt: number): void {
  const step = dt * (ringing ? 4 : 1);
  alarm.value = Math.min(1, Math.max(0, alarm.value + (ringing ? step : -step)));
  turn.value = (turn.value + dt * BEACONS.turns * Math.PI * 2) % (Math.PI * 2);
}
export const alarmNow = () => alarm.value;

/** A place counted in beacons: each has its own square, and is in the middle of it. */
const inBeacons = (xz: Node<'vec2'>) => xz.sub(walls.xy).div(BEACONS.apart);
/** Which way a beacon shines. Each has turned differently. */
const beamOf = (square: Node<'vec2'>) => {
  const a = turn.add(square.x.mul(1.7)).add(square.y.mul(2.9)).add(belowStorey().mul(1.1));
  return vec2(a.cos(), a.sin());
};
const belowStorey = () => positionWorld.y.add(0.02).div(CEILING_LAMPS.storey).floor();
/** Two beams, back to back. */
const beams = (cosine: Node<'float'>) => cosine.abs().pow(14);

const alarmLight = (normal: Node<'vec3'>) => {
  const at = inBeacons(positionWorld.xz).toVar();
  const from = at.fract().sub(0.5).toVar();
  const off = from.mul(BEACONS.apart).toVar();
  const above = belowLamps(positionWorld.y).sub(BEACONS.below);
  const to = vec3(off.x.negate(), above, off.y.negate()).toVar();
  const far = to.length().max(0.5).toVar();
  const out = off.length().max(0.05).toVar();
  const swept = beams(off.div(out).dot(beamOf(at.floor())));
  // Right under a beacon there is no way it does not shine.
  const lit = mix(float(0.35), swept, smoothstep(0.1, 0.9, out));
  const edge = from.abs().mul(2).pow(6).oneMinus().max(0);
  const facing = normal.dot(to).div(far).mul(0.75).add(0.25).max(0);
  return lit.mul(facing).mul(edge.x).mul(edge.y).div(far.mul(far).mul(0.3).add(1)).mul(7);
};

/** The glass of a beacon: bright when a beam points at you. */
export const beaconGlow = () => {
  const towards = cameraPosition.xz.sub(positionWorld.xz).normalize();
  const seen = beams(towards.dot(beamOf(inBeacons(positionWorld.xz).floor())));
  return uniform(RED).mul(alarm).mul(seen.mul(26).add(1.2)).mul(strength) as Node<'vec3'>;
};

/** What a lamp's own glass looks like. */
export const lampGlow = () => dimmed(uniform(LAMP_COLOUR).mul(LAMP.glare * 0.5) as Node<'vec3'>);
