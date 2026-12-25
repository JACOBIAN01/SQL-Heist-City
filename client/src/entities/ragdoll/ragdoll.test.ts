import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Blow } from './Blows';
import { Ragdoll, type PointName, type RagdollWorld } from './Ragdoll';

/** Somebody standing at the origin, facing −z. */
function standing(): Record<PointName, Vector3> {
  const at = (x: number, y: number, z = 0) => new Vector3(x, y, z);
  return {
    pelvis: at(0, 0.98),
    hipL: at(-0.1, 0.93),
    hipR: at(0.1, 0.93),
    chest: at(0, 1.32),
    shoulderL: at(-0.18, 1.45),
    shoulderR: at(0.18, 1.45),
    head: at(0, 1.65),
    elbowL: at(-0.22, 1.18),
    elbowR: at(0.22, 1.18),
    handL: at(-0.24, 0.93, -0.03),
    handR: at(0.24, 0.93, -0.03),
    kneeL: at(-0.1, 0.51, -0.01),
    kneeR: at(0.1, 0.51, -0.01),
    footL: at(-0.1, 0.09),
    footR: at(0.1, 0.09),
  };
}
const flat: RagdollWorld = { floorAt: () => 0 };
const hit = (x: number, z: number): Blow => ({ to: 'chest', velocity: new Vector3(x, 0, z) });

function fall(world = flat, velocity = new Vector3(), blow: Blow | undefined = hit(0, 4)) {
  const doll = new Ragdoll(standing(), world, velocity, blow);
  for (let i = 0; i < 60 * 7; i++) doll.update(1 / 60);
  return doll;
}
const between = (d: Ragdoll, a: PointName, b: PointName) =>
  d.points[a].at.distanceTo(d.points[b].at);

describe('Ragdoll', () => {
  it('ends flat on the ground, the way it was pushed', () => {
    const { points: p } = fall();
    for (const { at } of Object.values(p)) {
      expect(at.y).toBeGreaterThan(0.03);
      expect(at.y).toBeLessThan(0.5);
    }
    expect(p.head.at.z).toBeGreaterThan(0.4);
    expect(fall(flat, new Vector3(), hit(0, -4)).points.head.at.z).toBeLessThan(-0.4);
  });

  it('comes to rest, and then costs nothing', () => {
    const doll = fall();
    expect(doll.atRest).toBe(true);
    const before = doll.points.head.at.clone();
    doll.update(1);
    expect(doll.points.head.at).toEqual(before);
  });

  it('keeps the length of its bones', () => {
    const doll = fall(flat, new Vector3(6, 0, 0), hit(8, 3));
    const start = standing();
    for (const [a, b] of [
      ['hipL', 'kneeL'],
      ['kneeR', 'footR'],
      ['shoulderL', 'elbowL'],
      ['chest', 'head'],
    ] as const)
      expect(between(doll, a, b)).toBeCloseTo(start[a].distanceTo(start[b]), 1);
  });

  it('slides on when it was running', () => {
    const still = fall(flat, new Vector3(), hit(0.5, 0)).points.pelvis.at.x;
    const running = fall(flat, new Vector3(6, 0, 0), hit(0.5, 0)).points.pelvis.at.x;
    expect(running).toBeGreaterThan(still + 0.5);
  });

  it('survives a frame of two seconds and the hardest of pushes', () => {
    const doll = new Ragdoll(standing(), flat, new Vector3(20, 9, 20), hit(40, 40));
    for (let i = 0; i < 500; i++) doll.update(i % 7 ? 1 / 60 : 2);
    for (const { at } of Object.values(doll.points)) {
      expect(Number.isFinite(at.x + at.y + at.z)).toBe(true);
      expect(at.y).toBeLessThan(2);
    }
  });
});
