import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Scene,
  type Object3D,
} from 'three';
import { describe, expect, it } from 'vitest';
import { WarmUp } from './WarmUp';

describe('WarmUp', () => {
  const paint = new MeshBasicMaterial();
  const box = () => new Mesh(new BoxGeometry(), paint);

  /** Runs some frames and tells, for each, what was drawn that is not in the scene itself. */
  function play(warm: WarmUp, scene: Scene, frames: number, hurry = false, frameMs = 10) {
    const own = [...scene.children];
    return Array.from({ length: frames }, () => {
      warm.before(hurry, frameMs);
      const more = scene.children.filter((o) => !own.includes(o));
      for (const o of more) {
        expect(o.frustumCulled).toBe(false);
        expect(o.visible).toBe(true);
      }
      const seen = more.map((o: Object3D) => ({ o, size: o.matrix.determinant() }));
      warm.after();
      expect(scene.children).toEqual(own);
      return seen;
    });
  }

  it('draws one of each kind once, also of what is hidden, and shrunk to nothing', () => {
    const scene = new Scene();
    const hidden = new Group();
    hidden.visible = false;
    hidden.add(box(), box(), new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
    scene.add(hidden);
    const drawn = play(new WarmUp(scene), scene, 100).flat();
    expect(drawn).toHaveLength(2);
    expect(drawn.every((d) => d.size === 0)).toBe(true);
  });

  it('hands on what a thing carries as it is, without writing it out', () => {
    const scene = new Scene();
    const mesh = box();
    const picture = { toJSON: () => expect.unreachable('a picture was written out') };
    const carried = { picture };
    mesh.userData = carried;
    scene.add(mesh);
    const [drawn] = play(new WarmUp(scene), scene, 100).flat();
    expect(drawn?.o.userData.picture).toBe(picture);
    expect(mesh.userData).toBe(carried);
  });

  it('does the same for what arrives later', () => {
    const scene = new Scene();
    const warm = new WarmUp(scene);
    play(warm, scene, 1);
    scene.add(box());
    expect(play(warm, scene, 100).flat()).toHaveLength(1);
  });

  it('never does two soon after each other while you play', () => {
    const scene = new Scene();
    for (let i = 0; i < 5; i++) scene.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
    const at = play(new WarmUp(scene), scene, 200).flatMap((d, i) => d.map(() => i));
    expect(at).toHaveLength(5);
    for (let i = 1; i < at.length; i++)
      expect((at[i] as number) - (at[i - 1] as number)).toBeGreaterThan(10);
  });

  it('does more and more a frame behind the loading screen, until frames get long', () => {
    const scene = new Scene();
    for (let i = 0; i < 60; i++) scene.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
    const warm = new WarmUp(scene);
    expect(warm.done).toBe(false);
    const quick = play(warm, scene, 6, true, 20).map((d) => d.length);
    expect(quick[5]).toBeGreaterThan(quick[0] as number);
    const slow = play(warm, scene, 3, true, 300).map((d) => d.length);
    expect(slow[2]).toBeLessThan(quick[5] as number);
    play(warm, scene, 30, true, 20);
    expect(warm.done).toBe(true);
  });

  it('draws instanced meshes themselves, empty, and puts them back where they were', () => {
    const scene = new Scene();
    const group = new Group();
    const many = [1, 2, 3].map(() => new InstancedMesh(new BoxGeometry(), paint, 4));
    group.add(...many);
    (many[1] as InstancedMesh).visible = false;
    scene.add(group);
    const drawn = play(new WarmUp(scene), scene, 100).flat();
    expect(drawn.map((d) => d.o)).toEqual(many);
    expect(group.children).toEqual(many);
    expect(many.map((m) => [m.visible, m.count, m.frustumCulled])).toEqual([
      [true, 4, true],
      [false, 4, true],
      [true, 4, true],
    ]);
  });
});
