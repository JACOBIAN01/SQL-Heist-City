import { describe, expect, it } from 'vitest';
import { Matrix4, Scene, Vector3, type InstancedMesh } from 'three';
import type { BakedPedestrian } from './bakePedestrian';
import { HeldThings } from './HeldThings';
import { MOVES, type Move, type MoveFrames } from './moves';
import type { Figure } from './PedestrianMesh';

const still: MoveFrames = { start: 0, count: 1, seconds: 1, loop: true };
/** A body whose hand is a metre up and half a metre ahead, whatever it does. */
const baked = {
  moves: Object.fromEntries(Object.keys(MOVES).map((m) => [m, still])),
  handAt: (_row: number, out: Matrix4) => out.makeTranslation(0, 1, 0.5),
} as unknown as BakedPedestrian;

const at = { x: 10, y: 0.15, z: 20, heading: Math.PI / 2 };
const figure = (move: Move, left = 0): Figure => ({
  at,
  before: at,
  move,
  time: 0,
  timeBefore: 0,
  was: 'walk',
  wasTime: 0,
  left,
  shirt: 0,
  seed: 0,
});

describe('what people hold', () => {
  const scene = new Scene();
  const held = new HeldThings(scene);
  const mesh = (name: string) => scene.getObjectByName(name) as InstancedMesh;
  const show = (...figures: Figure[]) => {
    held.begin();
    for (const f of figures) held.add(f, baked);
    held.end();
  };

  it('a phone to look at or talk into, a cup to drink from, nothing otherwise', () => {
    show(figure('text'), figure('call'), figure('drink'), figure('walk'), figure('talk'));
    expect(mesh('held-phone')).toMatchObject({ count: 2, visible: true });
    expect(mesh('held-cup')).toMatchObject({ count: 1, visible: true });
    show(figure('walk'));
    expect(mesh('held-phone')).toMatchObject({ count: 0, visible: false });
  });

  it('goes where the hand is, turned with whoever it belongs to', () => {
    show(figure('text'));
    const place = new Matrix4();
    mesh('held-phone').getMatrixAt(0, place);
    const { x, y, z } = new Vector3().setFromMatrixPosition(place);
    expect([x, y, z].map((v) => +v.toFixed(3))).toEqual([10.5, 1.15, 20]);
  });

  it('is there only once the hand has come up for it', () => {
    show(figure('text', 0.8));
    expect(mesh('held-phone').count).toBe(0);
  });
});
