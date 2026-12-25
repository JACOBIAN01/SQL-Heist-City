import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { box, type GameMap } from '@heist/shared';
import { DownView } from './DownView';

const open: GameMap = { id: 'o', halfSize: 50, boxes: [], spawns: [] };
const body = { x: 3, y: 0, z: -2 };

describe('DownView', () => {
  it('rises over the body and turns round it, always looking at it', () => {
    const camera = new PerspectiveCamera();
    const view = new DownView(open);
    view.place(camera, body, 0, 1 / 60);
    const [low, side] = [camera.position.y, camera.position.x];
    for (let i = 0; i < 240; i++) view.place(camera, body, 0, 1 / 60);
    expect(camera.position.y).toBeGreaterThan(low + 2);
    expect(camera.position.x).toBeGreaterThan(side + 1);
    const seen = new Vector3(body.x, body.y + 0.3, body.z).project(camera);
    expect(Math.hypot(seen.x, seen.y)).toBeLessThan(0.05);
  });

  it('starts afresh each time, and stands still with less motion', () => {
    const camera = new PerspectiveCamera();
    const view = new DownView(open);
    view.place(camera, body, 0, 2);
    const later = camera.position.y;
    view.stop();
    view.place(camera, body, 0, 1 / 60);
    expect(camera.position.y).toBeLessThan(later);
    const calm = new DownView(open, () => true);
    calm.place(camera, body, 0, 1 / 60);
    const first = camera.position.clone();
    calm.place(camera, body, 0, 3);
    expect(camera.position.distanceTo(first)).toBeLessThan(1e-6);
  });

  it('stays under a ceiling', () => {
    const room: GameMap = { ...open, boxes: [box('interior', 3, -2, 20, 0.3, 20, 2.7)] };
    const camera = new PerspectiveCamera();
    const view = new DownView(room, () => true);
    view.place(camera, body, 0, 1);
    expect(camera.position.y).toBeLessThan(2.7);
  });
});
