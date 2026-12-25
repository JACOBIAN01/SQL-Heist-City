import type { PerspectiveCamera } from 'three';
import type { Action, GameMap } from '@heist/shared';
import type { I18n } from '../i18n/I18n';
import type { MessageKey } from '../i18n/en';
import type { Look } from '../render/PictureLook';
import { h } from '../ui/dom';
import { LOOKS } from './looks';
import { PhotoCamera } from './PhotoCamera';
import './photo.css';

interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** What photo mode needs of the game round it. */
export interface PhotoDeps {
  readonly map: GameMap;
  readonly i18n: I18n;
  /** Whether a key (`KeyboardEvent.code`) is one of those for an action. */
  readonly isKey: (action: Action, code: string) => boolean;
  readonly isHeld: (action: Action) => boolean;
  /** Your hands are on the camera (true), or back on the game. */
  readonly onToggle: (open: boolean) => void;
  /** How the picture is developed, and how strongly what is not `distance` metres away is blurred. */
  readonly develop: (look: Look, focus: { distance: number; blur: number } | undefined) => void;
  /** Without the picture effects there are no looks and no blur to choose. */
  readonly effects: boolean;
  readonly shutter: () => void;
  /** Draws every pixel of the screen (true) for as long as a picture takes, or as in play. */
  readonly sharpen: (on: boolean) => void;
  readonly onSaved?: () => void;
  /** The canvas the game is drawn on. */
  readonly canvas: HTMLCanvasElement;
  readonly save?: (picture: Blob, name: string) => void;
}

const LOOK_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'];
const BLUR_STEP = 0.25;
/** The wheel zooms by this much a notch; Q and E tilt this fast (rad/s). */
const ZOOM_STEP = 0.06;
const TILT_SPEED = 0.7;
const QUALITY = 0.95;
/** A picture is drawn sharper than play is: it takes this many frames to settle. */
const SETTLE_FRAMES = 12;

/**
 * Photo mode: the screen is cleared, the camera is in your hand, and a picture can be saved. The
 * world does not wait and you stand still meanwhile, so whoever gets hurt drops the camera
 * (`main.ts` closes it).
 */
export class PhotoMode {
  readonly root: HTMLElement;
  private readonly camera: PhotoCamera;
  private readonly bar = h('div', { class: 'photo-bar', attrs: { role: 'toolbar' } });
  private readonly flash = h('div', { class: 'photo-flash' });
  private look = 0;
  private blur = 0;
  /** Frames until the picture is taken; none is wanted at 0. */
  private settling = 0;

  constructor(private readonly deps: PhotoDeps) {
    this.camera = new PhotoCamera(deps.map);
    this.root = h(
      'section',
      { class: 'photo', attrs: { 'data-role': 'photo', hidden: '' } },
      this.flash,
      this.bar,
    );
    deps.i18n.onChange(() => this.draw());
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(camera: PerspectiveCamera, feet: Point, yaw: number, pitch: number): void {
    if (this.isOpen) return;
    this.camera.start(camera, feet, yaw, pitch);
    this.look = 0;
    this.blur = 0;
    this.root.hidden = false;
    this.deps.onToggle(true);
    this.develop();
  }

  close(): void {
    if (!this.isOpen) return;
    this.root.hidden = true;
    if (this.settling) this.deps.sharpen(false);
    this.settling = 0;
    this.deps.develop((LOOKS[0] as (typeof LOOKS)[number]).look, undefined);
    this.deps.onToggle(false);
  }

  /** Takes a picture, a few frames from now. */
  shoot(): void {
    if (!this.isOpen || this.settling) return;
    this.settling = SETTLE_FRAMES;
    this.deps.sharpen(true);
  }

  /** The mouse, or a stick, while the camera is in your hand. */
  readonly point = (dx: number, dy: number): void => this.camera.look(dx, dy);

  zoom(notches: number): void {
    this.camera.zoom(notches * ZOOM_STEP);
  }

  /** A key went down; true when it was for the camera (or for nothing: the game does not get it). */
  key(code: string): boolean {
    if (!this.isOpen) return false;
    if (code === 'Escape' || this.deps.isKey('photo', code)) this.close();
    else if (code === 'Enter') this.shoot();
    else if (code === 'BracketLeft') this.setBlur(this.blur - BLUR_STEP);
    else if (code === 'BracketRight') this.setBlur(this.blur + BLUR_STEP);
    else if (LOOK_KEYS.includes(code)) this.setLook(LOOK_KEYS.indexOf(code));
    // Flying is read from what is held (see `update`), so those keys go on to the sampler.
    else return false;
    return true;
  }

  /** Flies and places the camera; call after the game has placed its own. */
  update(camera: PerspectiveCamera, feet: Point, dtSeconds: number): void {
    const held = (a: Action) => (this.deps.isHeld(a) ? 1 : 0);
    const mine = this.camera;
    mine.move(
      held('right') - held('left'),
      held('jump') - held('crouch'),
      held('forward') - held('back'),
      dtSeconds,
    );
    mine.tilt((held('cover') - held('wheel')) * TILT_SPEED * dtSeconds);
    mine.place(camera, feet);
    if (this.blur > 0) this.develop();
  }

  get fov(): number {
    return this.camera.fov;
  }

  /** Call when the frame is drawn: the canvas holds the picture only until the page rests. */
  afterFrame(): void {
    if (!this.settling || --this.settling > 0) return;
    this.deps.shutter();
    this.flash.classList.remove('on');
    void this.flash.offsetWidth; // starts the flash again
    this.flash.classList.add('on');
    this.deps.canvas.toBlob(
      (picture) => {
        if (!picture) return;
        (this.deps.save ?? download)(picture, nameFor(new Date()));
        this.deps.onSaved?.();
      },
      'image/jpeg',
      QUALITY,
    );
    this.deps.sharpen(false);
  }

  private setLook(look: number): void {
    if (!this.deps.effects || !LOOKS[look]) return;
    this.look = look;
    this.develop();
    this.draw();
  }

  private setBlur(blur: number): void {
    if (!this.deps.effects) return;
    this.blur = Math.max(0, Math.min(1, blur));
    this.develop();
    this.draw();
  }

  private develop(): void {
    const { look } = LOOKS[this.look] as (typeof LOOKS)[number];
    const focus = this.blur > 0 ? { distance: this.camera.distance, blur: this.blur } : undefined;
    this.deps.develop(look, focus);
    if (!this.bar.childElementCount) this.draw();
  }

  private draw(): void {
    const t = (key: MessageKey) => this.deps.i18n.t(key);
    const button = (text: string, on: boolean | undefined, click: () => void) =>
      h('button', {
        text,
        attrs: { type: 'button', ...(on === undefined ? {} : { 'aria-pressed': String(on) }) },
        on: { click },
      });
    this.bar.setAttribute('aria-label', t('photo.title'));
    this.bar.replaceChildren(
      h('p', { class: 'photo-help', text: t('photo.help') }),
      ...(this.deps.effects
        ? [
            h(
              'div',
              { class: 'photo-looks', attrs: { role: 'group', 'aria-label': t('photo.looks') } },
              ...LOOKS.map(({ label }, i) =>
                button(`${i + 1} ${t(label)}`, i === this.look, () => this.setLook(i)),
              ),
            ),
            h(
              'div',
              { class: 'photo-looks', attrs: { role: 'group', 'aria-label': t('photo.blur') } },
              button('[ −', undefined, () => this.setBlur(this.blur - BLUR_STEP)),
              h('span', { text: `${t('photo.blur')} ${Math.round(this.blur * 100)}%` }),
              button('] +', undefined, () => this.setBlur(this.blur + BLUR_STEP)),
            ),
          ]
        : []),
      h(
        'div',
        { class: 'photo-looks' },
        button(t('photo.take'), undefined, () => this.shoot()),
        button(t('photo.leave'), undefined, () => this.close()),
      ),
    );
  }
}

/** `sql-heist-city-2026-12-25-14-03-22.jpg` */
export function nameFor(when: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const parts = [when.getMonth() + 1, when.getDate(), when.getHours(), when.getMinutes()];
  return `sql-heist-city-${[when.getFullYear(), ...parts.map(two), two(when.getSeconds())].join('-')}.jpg`;
}

function download(picture: Blob, name: string): void {
  const url = URL.createObjectURL(picture);
  const link = h('a', { attrs: { href: url, download: name } });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
