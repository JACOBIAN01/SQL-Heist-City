import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { WarmUp } from './WarmUp';

describe('WarmUp', () => {
  const paint = new MeshBasicMaterial();
  const box = () => new Mesh(new BoxGeometry(), paint);

  it('draws one of each kind once, also of what is hidden, and shrunk to nothing', () => {
    const scene = new Scene();
    const hidden = new Group();
    hidden.visible = false;
    hidden.add(box(), box(), new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
    scene.add(hidden);
    const warm = new WarmUp(scene);
    const drawn: number[] = [];
    for (let i = 0; i < 50; i++) {
      warm.update();
      drawn.push(scene.children.length - 1);
    }
    expect(drawn.slice(0, 3)).toEqual([1, 1, 0]);
    expect(drawn.reduce((a, b) => a + b)).toBe(2);
    expect(scene.children).toEqual([hidden]);
  });

  it('does the same for what arrives later', () => {
    const scene = new Scene();
    const warm = new WarmUp(scene);
    warm.update();
    scene.add(box());
    let drawn = 0;
    for (let i = 0; i < 50; i++) {
      warm.update();
      const copy = scene.children[1];
      if (!copy) continue;
      drawn++;
      expect(copy.matrix.determinant()).toBe(0);
      expect(copy.frustumCulled).toBe(false);
    }
    expect(drawn).toBe(1);
  });
});
