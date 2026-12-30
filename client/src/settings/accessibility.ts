import type { PlayerSettings } from '@heist/shared';
import { paletteVariables } from './palettes';

const VARIABLES = Object.keys(paletteVariables('default'));

let asked: typeof matchMedia | undefined;
let answer: MediaQueryList | undefined;

/** Whether the device asks for less motion. The browser keeps the one answer up to date; it is read several times a frame. */
export function systemReducedMotion(): boolean {
  if (typeof matchMedia !== 'function') return false;
  if (asked !== matchMedia) {
    asked = matchMedia;
    answer = matchMedia('(prefers-reduced-motion: reduce)');
  }
  return answer?.matches ?? false;
}

/** Motion that is off, for the player's choice or the device's. */
export function reducedMotion(settings: PlayerSettings, system = systemReducedMotion()): boolean {
  const choice = settings.access.reducedMotion;
  return choice === 'on' || (choice === 'system' && system);
}

/**
 * Puts the player's accessibility choices on the page (Phase 22.3): text size (every size in the
 * CSS is in rem, so one number scales the menus, HUD and pop-up), a colour palette (the CSS reads
 * `--c-good` and the like, falling back to the original colours), and less motion.
 */
export function applyAccessibility(
  settings: PlayerSettings,
  root: HTMLElement = document.documentElement,
  system = systemReducedMotion(),
): void {
  root.style.fontSize = `${16 * settings.access.textScale}px`;
  const { palette } = settings.access;
  root.dataset.palette = palette;
  // The default palette sets nothing: the CSS fallbacks are its colours, exactly as designed.
  for (const name of VARIABLES) root.style.removeProperty(name);
  if (palette !== 'default')
    for (const [name, value] of Object.entries(paletteVariables(palette)))
      root.style.setProperty(name, value);
  root.dataset.reducedMotion = reducedMotion(settings, system) ? 'on' : 'off';
}
