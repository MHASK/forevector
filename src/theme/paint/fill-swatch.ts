import { CHECKERBOARD_BACKGROUND } from '@/theme/paint/checkerboard'

/**
 * Forevector: the measured swatch, radius 3 over a checkerboard, its edge an inset 0.75px ring
 * drawn over the colour (`--color-swatch-ring`) rather than a border, so it keeps its size.
 */
export default {
  slots: {
    root: [
      'relative block overflow-hidden rounded-[0.1875rem] after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_0.046875rem_var(--color-swatch-ring)]',
      CHECKERBOARD_BACKGROUND
    ],
    preview: 'pointer-events-none absolute inset-0'
  }
} as const
