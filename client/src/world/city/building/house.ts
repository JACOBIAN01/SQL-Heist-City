import type { Rect } from '@heist/shared';
import type { Turn } from '../plan';
import type { StyleId } from './styles';

/** A picture twice as wide as high. */
export interface Advert {
  /** Its middle along the side, and its width (m). */
  readonly middle: number;
  readonly width: number;
  /** Which of the posters (Adverts.ts). */
  readonly poster: number;
}

/** One side of a house, as its builder sees it. */
export interface HouseSide {
  readonly turn: Turn;
  /** Looks onto a street: shops, doors and its best windows. Otherwise an alley or a yard. */
  readonly street: boolean;
  /** Storeys hidden behind a neighbour sharing this wall (none are built). */
  readonly hiddenStoreys: number;
  /** Ground-floor stretches something else fills: shop fronts (m along the side). */
  readonly shops: readonly { readonly from: number; readonly to: number }[];
  /** Stands on the roof, over the street. */
  readonly board?: Advert;
  /** Painted on this wall, which then has no windows. */
  readonly mural?: Advert;
  /** A stretch to leave open up to `height`: the door of a bank. */
  readonly gap?: { readonly from: number; readonly to: number; readonly height: number };
}

/**
 * A house before any geometry exists. Pure data, so what stands where can be tested without a GPU.
 * `rect` and the storeys the server knows are solid; whatever is above them is only looked at.
 */
export interface HousePlan {
  readonly rect: Rect;
  readonly storeys: number;
  readonly storeyHeight: number;
  readonly style: StyleId;
  /** All its choices (paint, windows, what stands on its roof) come from this. */
  readonly seed: string;
  readonly sides: readonly HouseSide[];
  /** Pushes the walls out from the footprint (m): a bank's own walls stand half outside it. */
  readonly outset?: number;
  /** False when something else draws the roof. */
  readonly roof: boolean;
  /** The one tall building of its district. */
  readonly landmark?: string;
}

/** A billboard begins this high above its roof (m): the parapet must not hide it. */
export const BOARD_FOOT = 1.7;
/** The parapet of a house stands this high (m) above its roof. */
export const PARAPET = 1;
export const houseTop = (h: HousePlan): number => h.storeys * h.storeyHeight;
