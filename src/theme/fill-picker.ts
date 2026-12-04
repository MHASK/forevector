import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the fill picker's controls in the measured look. Its strip tabs and gradient maker
 * have themes of their own (theme/forevector/paint); here are the mesh point and the image and
 * video sliders: a 12px rail in gray-5 with radius 6 reaching 10 past the thumb's travel, the
 * filled range at white 25% from the origin, the origin a 4px snap dot, and a 20 x 12 pill thumb
 * in solid white with the thumb shadow; a moved slider's thumb carries a short accent mark.
 */
const fillPickerTheme = {
  slots: {
    meshPoint: 'border border-white/40',
    adjustment: 'flex h-8 items-center gap-2',
    adjustmentLabel: 'w-20 shrink-0 truncate text-xs text-gray-1',
    adjustmentSlider: 'relative mx-2.5 flex h-6 flex-1 touch-none items-center select-none',
    adjustmentTrack:
      'absolute top-1/2 -inset-x-2.5 h-3 -translate-y-1/2 overflow-hidden rounded-md bg-slider-rail',
    adjustmentRange: 'absolute inset-y-0 bg-slider-fill',
    adjustmentOrigin: 'absolute top-1/2 left-1/2 size-1 -translate-1/2 rounded-full bg-slider-snap',
    adjustmentThumb: [
      'relative block h-3 w-5 rounded-md bg-slider-thumb shadow-(--fv-shadow-thumb) after:absolute after:inset-x-2 after:inset-y-1 after:rounded-full',
      focusStyles.ringStrong
    ]
  },
  variants: {
    active: {
      true: {
        meshPoint: 'border-white ring-1 ring-accent'
      },
      false: {}
    },
    adjusted: {
      true: { adjustmentThumb: 'after:bg-accent-blue' },
      false: {}
    }
  },
  defaultVariants: {
    active: false,
    adjusted: false
  }
}

export type FillPickerTheme = typeof fillPickerTheme
export default fillPickerTheme
