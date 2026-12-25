import { afterEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { box, DEFAULT_KEYS, type Action, type GameMap } from '@heist/shared';
import { I18n } from '../i18n/I18n';
import { LOOKS } from './looks';
import { PhotoCamera, REACH } from './PhotoCamera';
import { nameFor, PhotoMode, type PhotoDeps } from './PhotoMode';

const open: GameMap = { id: 'o', halfSize: 50, boxes: [], spawns: [] };
const feet = { x: 0, y: 0, z: 0 };
const HEAD = 1.55;

function behind(): PerspectiveCamera {
  const camera = new PerspectiveCamera(60);
  camera.position.set(0.5, 1.6, 3);
  return camera;
}

describe('PhotoCamera', () => {
  it('starts where the game’s camera was', () => {
    const camera = behind();
    const mine = new PhotoCamera(open);
    mine.start(camera, feet, 0.3, -0.1);
    const placed = new PerspectiveCamera();
    mine.place(placed, feet);
    expect(placed.position.distanceTo(camera.position)).toBeLessThan(1e-6);
    expect(placed.rotation.y).toBeCloseTo(0.3);
  });

  it('flies the way it looks, but never further off than its reach', () => {
    const camera = behind();
    const mine = new PhotoCamera(open);
    mine.start(camera, feet, 0, 0);
    mine.move(0, 0, 1, 0.5);
    mine.place(camera, feet);
    expect(camera.position.z).toBeLessThan(2.1); // ahead is −z
    for (let i = 0; i < 100; i++) mine.move(1, 0, 0, 0.1);
    mine.place(camera, feet);
    expect(camera.position.x).toBeGreaterThan(REACH * 0.8);
    expect(Math.hypot(camera.position.x, camera.position.y - HEAD, camera.position.z)).toBeCloseTo(
      REACH,
    );
  });

  it('does not go through a wall, or into the ground', () => {
    const wall: GameMap = { ...open, boxes: [box('wall', 0, 2, 10, 6, 0.5)] }; // z 1.75 to 2.25
    const camera = behind();
    const mine = new PhotoCamera(wall);
    mine.start(camera, feet, 0, 0);
    mine.place(camera, feet);
    expect(camera.position.z).toBeLessThan(1.75);
    for (let i = 0; i < 100; i++) mine.move(0, -1, 0, 0.1);
    mine.place(camera, feet);
    expect(camera.position.y).toBeGreaterThan(0.05);
  });

  it('turns slower through a long lens', () => {
    const turned = (fov: number) => {
      const camera = behind();
      camera.fov = fov;
      const mine = new PhotoCamera(open);
      mine.start(camera, feet, 0, 0);
      mine.look(-100, 0);
      mine.place(camera, feet);
      return camera.rotation.y;
    };
    expect(turned(20)).toBeCloseTo(turned(60) / 3);
  });
});

describe('PhotoMode', () => {
  function setup({ effects = true } = {}) {
    const held = new Set<Action>();
    const canvas = document.createElement('canvas');
    canvas.toBlob = (done) => done(new Blob(['picture']));
    const deps = {
      map: open,
      i18n: new I18n('en'),
      isKey: (action: Action, code: string) => DEFAULT_KEYS[action].includes(code),
      isHeld: (action: Action) => held.has(action),
      onToggle: vi.fn(),
      develop: vi.fn(),
      effects,
      shutter: vi.fn(),
      sharpen: vi.fn(),
      save: vi.fn(),
      canvas,
    } satisfies PhotoDeps;
    const photo = new PhotoMode(deps);
    document.body.append(photo.root);
    return { photo, deps, held };
  }
  afterEach(() => document.body.replaceChildren());

  it('opens and closes, telling the game each time, and leaves the plain look behind', () => {
    const { photo, deps } = setup();
    expect(photo.key('Digit3')).toBe(false); // closed: every key is the game's
    photo.open(behind(), feet, 0, 0);
    expect(photo.isOpen).toBe(true);
    expect(deps.onToggle).toHaveBeenLastCalledWith(true);
    expect(photo.key('Digit3')).toBe(true);
    expect(deps.develop).toHaveBeenLastCalledWith(LOOKS[2]?.look, undefined);
    expect(photo.key('KeyW')).toBe(false); // flying is read from what is held
    expect(photo.key('Escape')).toBe(true);
    expect(photo.isOpen).toBe(false);
    expect(deps.develop).toHaveBeenLastCalledWith(LOOKS[0]?.look, undefined);
    expect(deps.onToggle).toHaveBeenLastCalledWith(false);
  });

  it('saves one sharp picture a few frames after the click', () => {
    const { photo, deps } = setup();
    photo.open(behind(), feet, 0, 0);
    photo.shoot();
    photo.shoot(); // still at the first one
    expect(deps.sharpen).toHaveBeenLastCalledWith(true);
    photo.afterFrame();
    expect(deps.save).not.toHaveBeenCalled();
    for (let i = 0; i < 60; i++) photo.afterFrame();
    expect(deps.save).toHaveBeenCalledTimes(1);
    expect(deps.save.mock.calls[0]?.[1]).toMatch(/^sql-heist-city-\d{4}(-\d\d){5}\.jpg$/);
    expect(deps.sharpen).toHaveBeenLastCalledWith(false);
    expect(deps.shutter).toHaveBeenCalledTimes(1);
  });

  it('blurs the background, keeping you sharp while the camera moves', () => {
    const { photo, deps, held } = setup();
    const camera = behind();
    photo.open(camera, feet, 0, 0);
    photo.key('BracketRight');
    const first = deps.develop.mock.lastCall?.[1] as { distance: number; blur: number };
    expect(first.blur).toBeGreaterThan(0);
    held.add('forward');
    photo.update(camera, feet, 0.5);
    const next = deps.develop.mock.lastCall?.[1] as { distance: number };
    expect(next.distance).toBeLessThan(first.distance);
  });

  it('offers no looks or blur where there are no picture effects', () => {
    const { photo } = setup({ effects: false });
    photo.open(behind(), feet, 0, 0);
    expect(photo.root.querySelectorAll('button')).toHaveLength(2);
  });
});

describe('nameFor', () => {
  it('is the time the picture was taken', () => {
    expect(nameFor(new Date(2026, 11, 5, 9, 3, 7))).toBe('sql-heist-city-2026-12-05-09-03-07.jpg');
  });
});
