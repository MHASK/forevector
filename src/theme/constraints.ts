import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the measured constraints block. The two selects stack 8 apart in the wide column with
 * a line glyph in their 24px prefix cell; the pad beside them is 80 x 56 on the control wash with
 * radius 6, a cross of 1px lines whose set sides turn the accent blue.
 */
const constraintsTheme = {
  slots: {
    root: 'grid grid-cols-[minmax(0,1fr)_5rem] items-start gap-2',
    diagram: 'relative h-14 w-20 rounded-md bg-control',
    pin: [
      'absolute flex cursor-pointer items-center justify-center rounded-sm border border-transparent bg-transparent text-gray-4 hover:text-gray-1',
      focusStyles.ring
    ],
    pinMark: 'block rounded-full bg-current',
    scaleBadge:
      'pointer-events-none absolute inset-2 flex items-center justify-center text-4xs font-medium tracking-wide text-accent-blue uppercase',
    selects: 'grid min-w-0 gap-2',
    glyph:
      '-ms-1.5 flex w-6 shrink-0 items-center justify-center self-stretch text-control-icon [&_svg]:size-3'
  },
  variants: {
    active: {
      true: { pin: 'text-accent-blue hover:text-accent-blue' },
      false: {}
    },
    scale: {
      true: { diagram: 'ring-1 ring-accent-blue' },
      false: {}
    },
    pinPosition: {
      horizontalLeading: {
        pin: 'top-1/2 inset-s-1 h-7 w-4 -translate-y-1/2',
        pinMark: 'h-4 w-px'
      },
      horizontalTrailing: {
        pin: 'top-1/2 inset-e-1 h-7 w-4 -translate-y-1/2',
        pinMark: 'h-4 w-px'
      },
      verticalLeading: { pin: 'top-0.5 left-1/2 h-4 w-7 -translate-x-1/2', pinMark: 'h-px w-4' },
      verticalTrailing: {
        pin: 'bottom-0.5 left-1/2 h-4 w-7 -translate-x-1/2',
        pinMark: 'h-px w-4'
      },
      horizontalCenter: { pin: 'top-4 inset-s-8 h-6 w-4', pinMark: 'h-4 w-px' },
      verticalCenter: { pin: 'top-5 inset-s-7 h-4 w-6', pinMark: 'h-px w-4' }
    }
  },
  defaultVariants: {
    active: false,
    scale: false
  }
}

export type ConstraintsTheme = typeof constraintsTheme
export default constraintsTheme
