import type { PerspectiveCamera } from 'three';

/** How fast the view slides over (1/s). */
const RATE = 9;

/**
 * Slides the picture aside when a panel covers the right of the window (45.2), so your character
 * and whoever comes at you stay in the middle of the part you can see. The look direction does not
 * change: only where its centre is drawn, which `--view-aside` (px) tells the crosshair.
 */
export class ViewAside {
  private at = 0;

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly page: HTMLElement,
    private readonly size: () => { width: number; height: number } = () => ({
      width: window.innerWidth,
      height: window.innerHeight,
    }),
  ) {}

  /** `covered` is the panel's width (px), 0 with none; true when the camera's projection changed. */
  update(covered: number, dtSeconds: number): boolean {
    const { width, height } = this.size();
    // A panel over nearly everything (a phone screen) leaves nothing worth centring in.
    const want = covered > width * 0.75 ? 0 : covered / 2;
    if (want === 0 && this.at === 0) return false;
    this.at += (want - this.at) * (1 - Math.exp(-RATE * dtSeconds));
    if (Math.abs(want - this.at) < 0.5) this.at = want;
    if (this.at === 0) this.camera.clearViewOffset();
    else this.camera.setViewOffset(width, height, this.at, 0, width, height);
    this.page.style.setProperty('--view-aside', `${Math.round(this.at)}px`);
    return true;
  }
}
