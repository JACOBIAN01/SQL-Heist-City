import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Button, quantiseYaw } from '@heist/shared';
import { InputSampler } from './InputSampler';

let target: EventTarget;
let input: InputSampler;

const key = (type: 'keydown' | 'keyup', code: string, on: EventTarget = target) =>
  on.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
const move = (movementX: number, movementY: number) => {
  const event = new MouseEvent('mousemove');
  Object.defineProperty(event, 'movementX', { value: movementX });
  Object.defineProperty(event, 'movementY', { value: movementY });
  target.dispatchEvent(event);
};

beforeEach(() => {
  target = new EventTarget();
  input = new InputSampler(target, 0.01);
});
afterEach(() => input.destroy());

describe('InputSampler', () => {
  it('maps WASD to move axes', () => {
    key('keydown', 'KeyW');
    key('keydown', 'KeyD');
    const c = input.sample();
    expect(c.moveY).toBe(127);
    expect(c.moveX).toBe(127);
    key('keyup', 'KeyW');
    key('keydown', 'KeyS');
    expect(input.sample().moveY).toBe(-127);
  });

  it('keeps Ctrl for crouching: no browser shortcut on a game key, and a warning on Ctrl+W', () => {
    const press = (code: string) => {
      const event = new KeyboardEvent('keydown', { code, ctrlKey: true, cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(press('KeyS')).toBe(false); // the mouse is free: the browser's keys are the browser's
    input.setLooking(true);
    press('ControlLeft');
    expect(press('KeyS')).toBe(true);
    expect(press('KeyT')).toBe(false); // not a game key
    expect(input.closingByMistake).toBe(true);
    key('keyup', 'ControlLeft');
    expect(input.closingByMistake).toBe(false);
  });

  it('shoots and jumps on a tap that is over before the next command, once', () => {
    input.setLooking(true);
    input.pressMouse(0, true);
    input.pressMouse(0, false);
    key('keydown', 'Space');
    key('keyup', 'Space');
    expect(input.sample().buttons).toBe(Button.Fire | Button.Jump);
    expect(input.sample().buttons).toBe(0);
    input.setActionHeld('fire', true);
    input.setActionHeld('fire', false);
    expect(input.sample().buttons).toBe(Button.Fire);
    expect(input.sample().buttons).toBe(0);
  });

  it('forgets a tap once the mouse is given back', () => {
    input.setLooking(true);
    input.pressMouse(0, true);
    input.pressMouse(0, false);
    input.setLooking(false);
    expect(input.sample().buttons).toBe(0);
  });

  it('keeps the body still while the keys are for something else, but still knows what is held', () => {
    key('keydown', 'KeyW');
    key('keydown', 'Space');
    input.setStick(1, 0);
    input.setStill(true);
    expect(input.sample()).toMatchObject({ moveX: 0, moveY: 0, buttons: 0 });
    expect(input.isHeld('forward')).toBe(true);
    input.setStill(false);
    expect(input.sample().moveY).toBe(127);
  });

  it('cancels opposite keys', () => {
    key('keydown', 'KeyA');
    key('keydown', 'KeyD');
    expect(input.sample().moveX).toBe(0);
  });

  it('maps Space, Ctrl and Shift to buttons', () => {
    key('keydown', 'Space');
    key('keydown', 'ShiftLeft');
    key('keydown', 'ControlLeft');
    const { buttons } = input.sample();
    expect(buttons & Button.Jump).toBeTruthy();
    expect(buttons & Button.Sprint).toBeTruthy();
    expect(buttons & Button.Crouch).toBeTruthy();
    expect(buttons & Button.Fire).toBeFalsy();
  });

  it('emits wire-quantised angles and lag so prediction matches the server', () => {
    input.setLooking(true);
    move(-137, 0);
    input.setViewLag(117);
    const c = input.sample();
    expect(c.yaw).toBe(quantiseYaw(c.yaw));
    expect(c.viewLagMs).toBe(115);
  });

  it('numbers commands consecutively and wraps at 16 bits', () => {
    const first = input.sample().seq;
    expect(input.sample().seq).toBe(first + 1);
    for (let i = 0; i < 65536; i++) input.sample();
    expect(input.sample().seq).toBeLessThan(0x10000);
  });

  it('ignores mouse movement until the pointer is locked, then turns the view', () => {
    move(50, 0);
    expect(input.currentYaw).toBe(0);
    input.setLooking(true);
    move(50, 0);
    expect(input.currentYaw).toBeCloseTo(-0.5);
    move(0, -30);
    expect(input.currentPitch).toBeCloseTo(0.3);
  });

  it('aims with the right mouse button, and slows look while zoomed', () => {
    input.setLooking(true);
    input.pressMouse(2, true);
    expect(input.aiming).toBe(true);
    expect(input.sample().buttons & Button.Aim).toBe(Button.Aim);
    input.setLookScale(0.25);
    move(100, 0);
    expect(input.currentYaw).toBeCloseTo(-0.25);
    input.pressMouse(2, false);
    expect(input.sample().buttons & Button.Aim).toBe(0);
  });

  it('kicks the view up for recoil, within the pitch limit', () => {
    input.kick(0.1);
    expect(input.currentPitch).toBeCloseTo(0.1);
    input.kick(5);
    expect(input.currentPitch).toBeLessThan(1.5);
  });

  it('clamps pitch so the camera cannot flip over', () => {
    input.setLooking(true);
    move(0, -100000);
    expect(input.currentPitch).toBeLessThan(Math.PI / 2);
  });

  it('does not steal keys typed into the SQL editor or a field', () => {
    const editor = document.createElement('div');
    editor.className = 'cm-editor';
    const field = document.createElement('input');
    editor.append(field);
    document.body.append(editor);
    const doc = new InputSampler(document, 0.01);
    key('keydown', 'KeyW', field);
    expect(doc.sample().moveY).toBe(0);
    doc.destroy();
    editor.remove();
  });

  it('releases everything when the pointer lock is lost', () => {
    input.setLooking(true);
    key('keydown', 'KeyW');
    input.setLooking(false);
    expect(input.sample().moveY).toBe(0);
  });

  it('only fires while the pointer is locked', () => {
    input.pressMouse(0, true);
    expect(input.sample().buttons & Button.Fire).toBeFalsy();
    input.setLooking(true);
    input.pressMouse(0, true);
    expect(input.sample().buttons & Button.Fire).toBeTruthy();
    input.pressMouse(0, false);
    expect(input.sample().buttons & Button.Fire).toBeFalsy();
  });
});

describe('InputSampler: K fires', () => {
  it('holds the fire button while K is down', () => {
    const target = new EventTarget();
    const input = new InputSampler(target);
    expect(input.sample().buttons & Button.Fire).toBe(0);
    target.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK' }));
    expect(input.sample().buttons & Button.Fire).toBe(Button.Fire);
    target.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyK' }));
    expect(input.sample().buttons & Button.Fire).toBe(0);
  });
});

describe("InputSampler: the player's own settings (22.1, 22.2)", () => {
  it('follows remapped keys at once, and the old keys stop working', () => {
    let keys: Record<string, readonly string[]> = {};
    input.setBindings({
      keys: (a) =>
        keys[a] ??
        (
          {
            forward: ['KeyW'],
            back: ['KeyS'],
            left: ['KeyA'],
            right: ['KeyD'],
            jump: ['Space'],
            crouch: [],
            sprint: [],
            fire: [],
            aim: [],
          } as Record<string, string[]>
        )[a] ??
        [],
    });
    keys = { jump: ['KeyJ'], forward: ['ArrowUp'] };
    key('keydown', 'Space');
    expect(input.sample().buttons & Button.Jump).toBe(0);
    key('keydown', 'KeyJ');
    key('keydown', 'ArrowUp');
    const c = input.sample();
    expect(c.buttons & Button.Jump).toBe(Button.Jump);
    expect(c.moveY).toBe(127);
    // A key the page scrolls with is kept from doing so while it is a game key.
    const down = new KeyboardEvent('keydown', { code: 'ArrowUp', cancelable: true });
    target.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  });

  it('scales look speed and swaps up and down on request', () => {
    input.setLooking(true);
    move(0, 10);
    const normal = input.currentPitch;
    input.setLook(0, 0);
    input.setLookPreferences(2, true);
    move(0, 10);
    expect(input.currentPitch).toBeCloseTo(-normal * 2, 6);
  });

  it('takes movement, buttons and turning from a gamepad or touch control, added to the keys', () => {
    input.setStick(0.5, -1);
    expect(input.sample().moveY).toBe(-127);
    expect(input.sample().moveX).toBeGreaterThan(55);
    key('keydown', 'KeyW'); // keys and stick add, then are limited to full tilt
    expect(input.sample().moveY).toBe(0);
    input.setStick(0, 0);
    input.setActionHeld('fire', true);
    input.setActionHeld('aim', true);
    const c = input.sample();
    expect(c.buttons & Button.Fire).toBe(Button.Fire);
    expect(input.aiming).toBe(true);
    input.setActionHeld('fire', false);
    expect(input.sample().buttons & Button.Fire).toBe(0);
    const yaw = input.currentYaw;
    input.look(0.1, 0);
    expect(input.currentYaw).toBeCloseTo(yaw - 0.1, 6);
  });
});
