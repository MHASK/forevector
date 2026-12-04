import { focusStyles } from '@open-pencil/theme'

import { CHECKERBOARD_BACKGROUND } from '@/theme/paint/checkerboard'

/**
 * Forevector: the picker's upright alpha and hue strips. Each is 15 wide with radius 3.75 and a
 * 1px gray-5 ring; its thumb is a full-width 8px white pill with the thumb shadow, so the colour
 * stays readable on either side of it.
 */
export default {
  slots: {
    root: 'relative flex touch-none flex-col items-center rounded-[0.234375rem] select-none',
    track: [
      'absolute inset-0 overflow-hidden rounded-[inherit]',
      'after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_var(--color-gray-5)]'
    ],
    thumb: [
      'block h-2 w-[0.9375rem] rounded-full bg-slider-thumb shadow-(--fv-shadow-thumb)',
      focusStyles.ringStrong
    ]
  },
  variants: {
    checkerboard: {
      true: { root: CHECKERBOARD_BACKGROUND },
      false: {}
    }
  },
  defaultVariants: { checkerboard: false }
} as const
