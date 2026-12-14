import { describe, expect, it } from 'vitest';
import { Object3D, Quaternion, Vector3 } from 'three';
import { ArmReach } from './ArmReach';

/** A shoulder at (0.2, 1.4, 0) under a turned, scaled body; 0.3 m upper arm, 0.25 m forearm, bent. */
function arm() {
  const body = new Object3D();
  body.rotation.y = 0.7;
  body.scale.setScalar(0.96);
  const [upper, lower, hand] = [new Object3D(), new Object3D(), new Object3D()];
  body.add(upper.add(lower.add(hand)));
  upper.position.set(0.2, 1.4, 0);
  upper.rotation.set(0.3, 0.2, 0);
  lower.position.set(0, 0.3, 0);
  lower.rotation.x = 0.8;
  hand.position.set(0, 0.25, 0);
  hand.rotation.z = 0.4;
  body.updateMatrixWorld(true);
  return { body, upper, lower, hand, reach: new ArmReach(upper, lower, hand) };
}
const at = (o: Object3D) => o.getWorldPosition(new Vector3());

describe('a hand reaching for something', () => {
  it('lands on it and keeps its own turn', () => {
    const { upper, hand, reach } = arm();
    const turn = hand.getWorldQuaternion(new Quaternion());
    const target = at(upper).add(new Vector3(0.1, -0.15, -0.35));
    reach.apply(target, 1);
    expect(at(hand).distanceTo(target)).toBeLessThan(1e-4);
    expect(hand.getWorldQuaternion(new Quaternion()).angleTo(turn)).toBeLessThan(1e-4);
  });

  it('stretches toward what is out of reach without coming apart', () => {
    const { upper, lower, hand, reach } = arm();
    const target = at(upper).add(new Vector3(0, 0, -3));
    reach.apply(target, 1);
    expect(at(hand).distanceTo(at(upper))).toBeCloseTo(0.55 * 0.96 * 0.995, 3);
    expect(at(hand).distanceTo(at(lower))).toBeCloseTo(0.25 * 0.96, 5);
    expect(at(hand).sub(at(upper)).normalize().z).toBeCloseTo(-1, 4);
  });

  it('goes part of the way by weight, and gives the animation its pose back', () => {
    const { upper, lower, hand, reach } = arm();
    const poses = [upper, lower, hand].map((b) => b.quaternion.clone());
    const start = at(hand);
    const target = at(upper).add(new Vector3(0.1, -0.15, -0.35));
    reach.apply(target, 0.5);
    expect(at(hand).distanceTo(start.clone().lerp(target, 0.5))).toBeLessThan(1e-4);
    reach.undo();
    [upper, lower, hand].forEach((b, i) =>
      expect(b.quaternion.angleTo(poses[i] as Quaternion)).toBeLessThan(1e-6),
    );
  });

  it('does nothing without weight', () => {
    const { hand, reach } = arm();
    const start = at(hand);
    reach.apply(new Vector3(1, 1, 1), 0);
    expect(at(hand).distanceTo(start)).toBe(0);
  });
});
