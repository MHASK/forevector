import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the measured alignment pad, 112 x 56 on the control wash with radius 4 and no
 * shadow, a 3 x 3 grid of cells each holding a 2px dot in gray-3; the chosen cell shows a
 * three-bar alignment glyph in the accent blue, and a cell under the pointer lifts its dot to
 * gray-1.
 */
const layoutAlignmentTheme = {
  slots: {
    grid: 'grid h-14 w-28 shrink-0 grid-cols-3 grid-rows-3 rounded bg-control',
    cell: [
      'group/cell flex min-h-0 min-w-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent',
      focusStyles.ringInset
    ],
    dot: 'size-0.5 rounded-full bg-gray-3 group-hover/cell:bg-gray-1',
    glyph: 'size-3 text-accent-blue'
  },
  variants: {
    active: {
      true: { cell: '' },
      false: { cell: '' }
    },
    disabled: {
      true: { cell: 'pointer-events-none opacity-50' },
      false: {}
    }
  },
  defaultVariants: {
    active: false,
    disabled: false
  }
}

export type LayoutAlignmentTheme = typeof layoutAlignmentTheme
export default layoutAlignmentTheme
