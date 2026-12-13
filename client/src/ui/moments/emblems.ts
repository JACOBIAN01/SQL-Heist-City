/** The moments that get a card. */
export type MomentKind = 'start' | 'vault' | 'score' | 'lost' | 'caught' | 'driver' | 'stunt';

const svg = (body: string): string =>
  `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** Drawn for this game: a few strokes each, in the card's colour. */
export const EMBLEMS: Readonly<Record<MomentKind, string>> = {
  // A key in the ignition, speed lines behind it.
  start: svg(
    '<circle cx="42" cy="24" r="11"/><path d="M34 32 18 48M24 42l6 6M4 16h16M8 26h10M4 36h8"/>',
  ),
  // A vault wheel with its bolts drawn.
  vault: svg(
    '<circle cx="32" cy="32" r="24"/><circle cx="32" cy="32" r="8"/><path d="M32 24V14M32 50V40M24 32H14M50 32H40M26 26l-7-7M45 45l-7-7M38 26l7-7M19 45l7-7"/>',
  ),
  // A full bag, shut tight.
  score: svg(
    '<path d="M22 20c-12 10-16 20-14 30 1 5 4 7 9 7h30c5 0 8-2 9-7 2-10-2-20-14-30Z"/><path d="M20 8h24l-4 12H24Z"/><path d="M38 32c-2-3-12-4-12 2s12 3 12 9-10 5-12 2M32 27v4M32 46v4"/>',
  ),
  // A street that turns away, and an empty star.
  lost: svg(
    '<path d="m20 6 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1Z" opacity=".5"/><path d="M30 60c0-14 22-14 22-30M44 60c0-8 16-14 16-28"/>',
  ),
  // A jump: up a ramp and through the air.
  stunt: svg('<path d="M4 54h26V36ZM34 28c8-12 18-10 24 6M58 34l2-10M58 34l-10-3"/>'),
  // Bars.
  caught: svg('<path d="M10 8h44M10 56h44M16 8v48M27 8v48M38 8v48M49 8v48M10 32h44"/>'),
  // A steering wheel.
  driver: svg(
    '<circle cx="32" cy="32" r="25"/><circle cx="32" cy="34" r="6"/><path d="M8 28c14-6 34-6 48 0M29 40l-6 15M35 40l6 15"/>',
  ),
};
