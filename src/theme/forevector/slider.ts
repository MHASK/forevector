import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the measured value slider (Radius): a 24px row holding a 12px rail in gray-5 with
 * radius 6 that reaches 10 past the thumb's travel, the range from the start in the slider fill
 * (white or black at 25%), and a 20 x 12 pill thumb in solid near-white with the thumb shadow.
 * Mixed or disabled values draw the rail alone.
 */
export default {
  slots: {
    root: 'relative mx-2.5 flex h-6 min-w-0 flex-1 touch-none items-center select-none data-[disabled]:opacity-50',
    track:
      'absolute top-1/2 -inset-x-2.5 h-3 -translate-y-1/2 overflow-hidden rounded-md bg-slider-rail',
    range: 'absolute inset-y-0 inset-s-0 bg-slider-fill',
    thumb: [
      'relative block h-3 w-5 cursor-grab rounded-md bg-slider-thumb shadow-(--fv-shadow-thumb) active:cursor-grabbing',
      focusStyles.ringStrong
    ]
  },
  variants: {
    mixed: {
      true: { range: 'hidden', thumb: 'opacity-0' },
      false: {}
    }
  },
  defaultVariants: { mixed: false }
} as const
