import type { MessageKey } from '../i18n/en';
import { PLAIN, type Look } from '../render/PictureLook';

/** The looks a photo can be given. */
export const LOOKS: readonly { readonly label: MessageKey; readonly look: Look }[] = [
  { label: 'photo.look.plain', look: PLAIN },
  {
    label: 'photo.look.vivid',
    look: { colour: 1.3, contrast: 1.12, tint: [1, 1, 1], corners: 0.2, grain: 0 },
  },
  {
    label: 'photo.look.golden',
    look: { colour: 1.08, contrast: 1.05, tint: [1.16, 1, 0.78], corners: 0.3, grain: 0 },
  },
  {
    label: 'photo.look.cold',
    look: { colour: 0.8, contrast: 1.12, tint: [0.84, 1, 1.2], corners: 0.4, grain: 0.05 },
  },
  {
    label: 'photo.look.film',
    look: { colour: 0.66, contrast: 0.94, tint: [1.1, 1.02, 0.88], corners: 0.45, grain: 0.22 },
  },
  {
    label: 'photo.look.noir',
    look: { colour: 0, contrast: 1.35, tint: [1, 1, 1], corners: 0.7, grain: 0.18 },
  },
];
