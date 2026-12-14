import { Object3D, Scene } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { RISE_STEPS, createBody } from '@heist/shared';
import type { CharacterRig } from '../entities/CharacterRig';
import { CameraFeel } from '../render/CameraFeel';
import { OwnBody, type OwnBodyFrame } from './OwnBody';

const fakeRig = () =>
  ({
    object: new Object3D(),
    animation: 'idle' as const,
    holdItem: vi.fn(),
    fired: vi.fn(),
    raise: vi.fn(),
    setCarrying: vi.fn(),
    setAimPitch: vi.fn(),
    setFar: vi.fn(),
    flinch: vi.fn(),
    punch: vi.fn(),
    collapse: vi.fn(),
    rise: vi.fn(),
    stand: vi.fn(),
    update: vi.fn(),
  }) satisfies CharacterRig;

function setup() {
  const rig = fakeRig();
  const scene = new Scene();
  const feel = new CameraFeel();
  const body = new OwnBody(scene, rig, feel, 0);
  const frame = (over: Partial<OwnBodyFrame> = {}): OwnBodyFrame => ({
    body: createBody(0, 0, 0),
    at: { x: 1, y: 2, z: 3 },
    alive: true,
    hidden: false,
    aiming: false,
    yaw: 0,
    pitch: 0,
    ...over,
  });
  return { rig, scene, feel, body, frame };
}

describe('OwnBody', () => {
  it('becomes somebody else with the same gun and bag, where they stood', () => {
    const { rig, scene, body, frame } = setup();
    body.hold(4);
    body.setCarrying(true);
    body.update(frame(), 0.016);
    const other = fakeRig();
    body.become(other);
    expect(scene.children).toEqual([other.object]);
    expect(rig.object.parent).toBeNull();
    expect(other.object.position.toArray()).toEqual([1, 2, 3]);
    expect(other.holdItem).toHaveBeenCalledOnce();
    expect(other.setCarrying).toHaveBeenCalledWith(true);
    expect(body.held).toBe(4);
    body.update(frame(), 0.016);
    expect(other.update).toHaveBeenCalledOnce();
    expect(rig.update).toHaveBeenCalledOnce();
  });

  it('is drawn where the prediction says, and not at the wheel or dead', () => {
    const { rig, body, frame } = setup();
    body.update(frame(), 0.016);
    expect(rig.object.position.toArray()).toEqual([1, 2, 3]);
    expect(rig.object.visible).toBe(true);
    body.update(frame({ hidden: true }), 0.016);
    expect(rig.object.visible).toBe(false);
    body.update(frame({ alive: false }), 0.016);
    expect(rig.object.visible).toBe(false);
  });

  it('changes the gun in hand only when it is another one', () => {
    const { rig, body } = setup();
    body.hold(1);
    body.hold(1);
    body.hold(0);
    expect(rig.holdItem).toHaveBeenCalledTimes(2);
    expect(rig.holdItem).toHaveBeenLastCalledWith(undefined);
  });

  it('falls when knocked down, lies still, and rises for the last steps', () => {
    const { rig, body, frame } = setup();
    const flying = { ...createBody(0, 0, 0), down: RISE_STEPS + 10, vx: 6 };
    body.update(frame({ body: flying }), 0.016);
    expect(rig.collapse).toHaveBeenCalledExactlyOnceWith(true);
    const yaw = body.yaw;
    body.update(frame({ body: flying }), 0.5);
    expect(body.yaw).toBe(yaw);
    body.update(frame({ body: { ...flying, down: RISE_STEPS } }), 0.016);
    expect(rig.rise).toHaveBeenCalledTimes(1);
  });

  it('faces the crosshair for a moment after a shot from the hip', () => {
    const { body, frame } = setup();
    body.fired(0.01);
    for (let i = 0; i < 30; i++) body.update(frame({ yaw: 1 }), 0.016);
    expect(body.yaw).toBeCloseTo(1, 1);
  });

  it('shakes the view when health drops, not when it rises', () => {
    const { body, feel } = setup();
    const jolt = vi.spyOn(feel, 'jolt');
    body.health(50);
    expect(jolt).not.toHaveBeenCalled();
    body.health(30);
    expect(jolt).toHaveBeenCalledExactlyOnceWith(0.4);
  });
});
